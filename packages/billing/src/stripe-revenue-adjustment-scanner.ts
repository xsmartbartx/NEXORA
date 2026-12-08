import { inArray } from "drizzle-orm";
import { db, growthRevenueEvents } from "@nexora/database";
import { validateStripeBackfillPageSize, validateStripeBackfillWindow, type StripeBackfillWindow } from "./stripe-backfill-core";
import { getStripeClient, isStripeConfigured } from "./stripe-client";

type StripeRecord = Record<string, unknown>;

function asRecord(value: unknown): StripeRecord | null {
  return typeof value === "object" && value !== null ? value as StripeRecord : null;
}

function objectId(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) return value;
  const record = asRecord(value);
  return typeof record?.id === "string" && record.id.length > 0 ? record.id : null;
}

function invoiceIdFromRefund(value: unknown): string | null {
  const refund = asRecord(value);
  const charge = asRecord(refund?.charge);
  return objectId(charge?.invoice);
}

export type StripeRevenueAdjustmentType = "refund" | "credit_note";
export type StripeRevenueAdjustmentStatus = "pending" | "succeeded" | "failed" | "canceled" | "requires_action" | "issued" | "void";

export interface StripeRevenueAdjustmentSnapshot {
  objectId: string;
  adjustmentType: StripeRevenueAdjustmentType;
  invoiceId: string;
  status: StripeRevenueAdjustmentStatus;
  amountMinor: number;
  currency: string;
  occurredAt: Date;
}

function validMoney(value: unknown): value is number {
  return Number.isSafeInteger(value) && (value as number) >= 0;
}

/** Extracts refund facts only when Stripe has expanded the charge->invoice relation. */
export function normalizeStripeRefund(value: unknown): StripeRevenueAdjustmentSnapshot | null {
  const refund = asRecord(value);
  const id = typeof refund?.id === "string" ? refund.id : null;
  const invoiceId = invoiceIdFromRefund(value);
  const status = refund?.status;
  const amount = refund?.amount;
  const currency = typeof refund?.currency === "string" ? refund.currency.toLowerCase() : "";
  const created = refund?.created;
  if (
    !id || !invoiceId ||
    !["pending", "succeeded", "failed", "canceled", "requires_action"].includes(String(status)) ||
    !validMoney(amount) || !/^[a-z]{3}$/.test(currency) ||
    !Number.isSafeInteger(created) || (created as number) <= 0
  ) return null;
  return {
    objectId: id,
    adjustmentType: "refund",
    invoiceId,
    status: status as StripeRevenueAdjustmentStatus,
    amountMinor: amount,
    currency,
    occurredAt: new Date((created as number) * 1000),
  };
}

/** Stripe credit notes are tied directly to an invoice; metadata is never consulted. */
export function normalizeStripeCreditNote(value: unknown): StripeRevenueAdjustmentSnapshot | null {
  const note = asRecord(value);
  const id = typeof note?.id === "string" ? note.id : null;
  const invoiceId = objectId(note?.invoice);
  const status = note?.status;
  const amount = note?.total;
  const currency = typeof note?.currency === "string" ? note.currency.toLowerCase() : "";
  const created = note?.created;
  if (
    !id || !invoiceId || !["issued", "void"].includes(String(status)) ||
    !validMoney(amount) || !/^[a-z]{3}$/.test(currency) ||
    !Number.isSafeInteger(created) || (created as number) <= 0
  ) return null;
  return {
    objectId: id,
    adjustmentType: "credit_note",
    invoiceId,
    status: status as StripeRevenueAdjustmentStatus,
    amountMinor: amount,
    currency,
    occurredAt: new Date((created as number) * 1000),
  };
}

export interface StripeAdjustmentInvoiceMapping {
  orgId: string;
  invoiceId: string;
  currency: string;
}

export interface StripeAdjustmentPageClassification {
  items: StripeRevenueAdjustmentSnapshot[];
  skippedOtherTenantCount: number;
  skippedUnmappedCount: number;
  rejectedCount: number;
  currencyMismatchCount: number;
}

/** Tenant ownership comes only from the persisted invoice ledger, never Stripe metadata. */
export function classifyStripeRevenueAdjustmentsForTenant(input: {
  orgId: string;
  records: Array<StripeRevenueAdjustmentSnapshot | null>;
  mappings: StripeAdjustmentInvoiceMapping[];
}): StripeAdjustmentPageClassification {
  const mappingByInvoice = new Map(input.mappings.map((mapping) => [mapping.invoiceId, mapping]));
  const items: StripeRevenueAdjustmentSnapshot[] = [];
  let skippedOtherTenantCount = 0;
  let skippedUnmappedCount = 0;
  let rejectedCount = 0;
  let currencyMismatchCount = 0;
  for (const record of input.records) {
    if (!record) {
      rejectedCount += 1;
      continue;
    }
    const mapping = mappingByInvoice.get(record.invoiceId);
    if (!mapping) {
      skippedUnmappedCount += 1;
      continue;
    }
    if (mapping.orgId !== input.orgId) {
      skippedOtherTenantCount += 1;
      continue;
    }
    if (mapping.currency.toLowerCase() !== record.currency) {
      currencyMismatchCount += 1;
      continue;
    }
    items.push(record);
  }
  return { items, skippedOtherTenantCount, skippedUnmappedCount, rejectedCount, currencyMismatchCount };
}

interface StripeAdjustmentCursor {
  refunds: string | null;
  creditNotes: string | null;
}

function decodeCursor(value: string | null | undefined): StripeAdjustmentCursor {
  if (!value) return { refunds: null, creditNotes: null };
  if (value.length > 1024) throw new Error("invalid_adjustment_cursor");
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Record<string, unknown>;
    const refunds = parsed.refunds;
    const creditNotes = parsed.creditNotes;
    if (
      (refunds !== null && (typeof refunds !== "string" || refunds.length < 1 || refunds.length > 255)) ||
      (creditNotes !== null && (typeof creditNotes !== "string" || creditNotes.length < 1 || creditNotes.length > 255))
    ) throw new Error("invalid_adjustment_cursor");
    return { refunds: refunds as string | null, creditNotes: creditNotes as string | null };
  } catch {
    throw new Error("invalid_adjustment_cursor");
  }
}

function encodeCursor(cursor: StripeAdjustmentCursor): string | null {
  if (!cursor.refunds && !cursor.creditNotes) return null;
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

function nextCursor(input: {
  previous: string | null;
  hasMore: boolean;
  lastId: string | null;
}): string | null {
  if (!input.hasMore) return null;
  if (!input.lastId || input.lastId === input.previous || input.lastId.length > 255) {
    throw new Error("adjustment_cursor_did_not_advance");
  }
  return input.lastId;
}

export interface ScanStripeRevenueAdjustmentPageInput {
  orgId: string;
  window: StripeBackfillWindow;
  pageSize?: number;
  startingAfter?: string | null;
}

export interface ScanStripeRevenueAdjustmentPageResult extends StripeAdjustmentPageClassification {
  sourceRecordsScanned: number;
  pagesScanned: number;
  nextCursor: string | null;
  paginationComplete: boolean;
  sourceSnapshotAt: Date;
}

/**
 * Reads one bounded page from both Stripe adjustment collections. The opaque
 * checkpoint carries independent cursors so one exhausted collection does not
 * prevent the other from continuing. This scanner never writes the ledger.
 */
export async function scanStripeRevenueAdjustmentPage(
  input: ScanStripeRevenueAdjustmentPageInput,
): Promise<ScanStripeRevenueAdjustmentPageResult> {
  if (!/^org_[A-Za-z0-9]{1,120}$/.test(input.orgId)) throw new Error("invalid_organisation_id");
  const window = validateStripeBackfillWindow(input.window);
  const limit = validateStripeBackfillPageSize(input.pageSize ?? 100);
  const cursor = decodeCursor(input.startingAfter);
  if (!isStripeConfigured()) throw new Error("stripe_not_configured");

  const stripe = getStripeClient();
  const [refundPage, creditNotePage] = await Promise.all([
    stripe.refunds.list({
      created: { gte: window.startSeconds, lt: window.endSeconds },
      limit,
      expand: ["data.charge"],
      ...(cursor.refunds ? { starting_after: cursor.refunds } : {}),
    }),
    stripe.creditNotes.list({
      created: { gte: window.startSeconds, lt: window.endSeconds },
      limit,
      ...(cursor.creditNotes ? { starting_after: cursor.creditNotes } : {}),
    }),
  ]);

  const refundSnapshots = refundPage.data.map(normalizeStripeRefund);
  const creditNoteSnapshots = creditNotePage.data.map(normalizeStripeCreditNote);
  const normalized = [...refundSnapshots, ...creditNoteSnapshots];
  const invoiceIds = [...new Set(normalized.flatMap((item) => item ? [item.invoiceId] : []))];
  const mappings = invoiceIds.length
    ? await db.select({
        orgId: growthRevenueEvents.orgId,
        invoiceId: growthRevenueEvents.stripeInvoiceId,
        currency: growthRevenueEvents.currency,
      }).from(growthRevenueEvents).where(inArray(growthRevenueEvents.stripeInvoiceId, invoiceIds))
    : [];
  const classification = classifyStripeRevenueAdjustmentsForTenant({
    orgId: input.orgId,
    records: normalized,
    mappings,
  });

  const lastRefundId = refundPage.data.length
    ? objectId(asRecord(refundPage.data[refundPage.data.length - 1])?.id)
    : null;
  const lastCreditNoteId = creditNotePage.data.length
    ? objectId(asRecord(creditNotePage.data[creditNotePage.data.length - 1])?.id)
    : null;
  const next = {
    refunds: nextCursor({ previous: cursor.refunds, hasMore: refundPage.has_more, lastId: lastRefundId }),
    creditNotes: nextCursor({ previous: cursor.creditNotes, hasMore: creditNotePage.has_more, lastId: lastCreditNoteId }),
  };
  return {
    ...classification,
    sourceRecordsScanned: refundPage.data.length + creditNotePage.data.length,
    pagesScanned: 1,
    nextCursor: encodeCursor(next),
    paginationComplete: next.refunds === null && next.creditNotes === null,
    sourceSnapshotAt: new Date(),
  };
}
