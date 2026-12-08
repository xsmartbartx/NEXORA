import { inArray } from "drizzle-orm";
import { db, subscriptions } from "@nexora/database";
import {
  resolveStripeBackfillPageProgress,
  validateStripeBackfillPageSize,
  validateStripeBackfillWindow,
  type StripeBackfillWindow,
} from "./stripe-backfill-core";
import { getStripeClient, isStripeConfigured } from "./stripe-client";

type StripeRecord = Record<string, unknown>;

function asRecord(value: unknown): StripeRecord | null {
  return typeof value === "object" && value !== null ? (value as StripeRecord) : null;
}

function objectId(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) return value;
  const record = asRecord(value);
  return typeof record?.id === "string" && record.id.length > 0 ? record.id : null;
}

export interface StripePaidInvoiceSnapshot {
  invoiceId: string;
  subscriptionId: string;
  amountPaidMinor: number;
  currency: string;
  billingReason: string | null;
  invoiceCreatedAt: Date;
  paidAt: Date;
}

export interface StripeInvoiceTenantMapping {
  orgId: string;
  stripeSubscriptionId: string;
  stripeCustomerId: string;
}

export interface StripeInvoicePageClassification {
  items: StripePaidInvoiceSnapshot[];
  skippedOtherTenantCount: number;
  skippedUnmappedCount: number;
  rejectedCount: number;
  customerMismatchCount: number;
}

/**
 * Extract only paid invoice facts. The subscription reference is required;
 * invoice metadata, customer email and other contact fields are never used
 * for tenant assignment.
 */
export function normalizeStripePaidInvoice(value: unknown): StripePaidInvoiceSnapshot | null {
  const invoice = asRecord(value);
  if (!invoice || invoice.status !== "paid") return null;

  const invoiceId = typeof invoice.id === "string" ? invoice.id : null;
  const customerId = objectId(invoice.customer);
  const parent = asRecord(invoice.parent);
  const subscriptionDetails = asRecord(parent?.subscription_details);
  const subscriptionId =
    objectId(invoice.subscription) ?? objectId(subscriptionDetails?.subscription);
  const amountPaid = invoice.amount_paid;
  const currency = typeof invoice.currency === "string" ? invoice.currency.toLowerCase() : "";
  const created = invoice.created;
  const transitions = asRecord(invoice.status_transitions);
  const paidAt = transitions?.paid_at;

  if (
    !invoiceId ||
    !customerId ||
    !subscriptionId ||
    !Number.isSafeInteger(amountPaid) ||
    (amountPaid as number) < 0 ||
    !/^[a-z]{3}$/.test(currency) ||
    !Number.isSafeInteger(created) ||
    !Number.isSafeInteger(paidAt) ||
    (paidAt as number) <= 0
  ) {
    return null;
  }

  return {
    invoiceId,
    subscriptionId,
    amountPaidMinor: amountPaid as number,
    currency,
    billingReason: typeof invoice.billing_reason === "string" ? invoice.billing_reason : null,
    invoiceCreatedAt: new Date((created as number) * 1000),
    paidAt: new Date((paidAt as number) * 1000),
  };
}

/**
 * Tenant assignment is based exclusively on a persisted subscription mapping
 * and a matching Stripe customer ID. Unmapped records are not attributed.
 */
export function classifyStripeInvoicePageForTenant(input: {
  orgId: string;
  invoices: unknown[];
  mappings: StripeInvoiceTenantMapping[];
}): StripeInvoicePageClassification {
  const mappingBySubscription = new Map(
    input.mappings.map((mapping) => [mapping.stripeSubscriptionId, mapping]),
  );
  const items: StripePaidInvoiceSnapshot[] = [];
  let skippedOtherTenantCount = 0;
  let skippedUnmappedCount = 0;
  let rejectedCount = 0;
  let customerMismatchCount = 0;

  for (const rawInvoice of input.invoices) {
    const snapshot = normalizeStripePaidInvoice(rawInvoice);
    if (!snapshot) {
      rejectedCount += 1;
      continue;
    }
    const invoice = asRecord(rawInvoice);
    const customerId = objectId(invoice?.customer);
    const mapping = mappingBySubscription.get(snapshot.subscriptionId);
    if (!mapping) {
      skippedUnmappedCount += 1;
      continue;
    }
    if (mapping.stripeCustomerId !== customerId) {
      customerMismatchCount += 1;
      continue;
    }
    if (mapping.orgId !== input.orgId) {
      skippedOtherTenantCount += 1;
      continue;
    }
    items.push(snapshot);
  }

  return { items, skippedOtherTenantCount, skippedUnmappedCount, rejectedCount, customerMismatchCount };
}

export interface ScanStripePaidInvoicePageInput {
  orgId: string;
  window: StripeBackfillWindow;
  pageSize?: number;
  startingAfter?: string | null;
}

export interface ScanStripePaidInvoicePageResult extends StripeInvoicePageClassification {
  sourceRecordsScanned: number;
  pagesScanned: number;
  nextCursor: string | null;
  paginationComplete: boolean;
  sourceSnapshotAt: Date;
}

/**
 * Read one page of paid Stripe invoices for a bounded invoice-created window.
 * This function is deliberately read-only: it does not mutate the revenue
 * ledger, reconciliation run, checkpoint, or coverage watermark.
 */
export async function scanStripePaidInvoicePage(
  input: ScanStripePaidInvoicePageInput,
): Promise<ScanStripePaidInvoicePageResult> {
  if (!/^org_[A-Za-z0-9]{1,120}$/.test(input.orgId)) {
    throw new Error("Invalid organisation identifier");
  }
  const window = validateStripeBackfillWindow(input.window);
  const limit = validateStripeBackfillPageSize(input.pageSize ?? 100);
  if (input.startingAfter !== undefined && input.startingAfter !== null &&
      (input.startingAfter.length < 1 || input.startingAfter.length > 255)) {
    throw new Error("Invalid Stripe backfill cursor");
  }
  if (!isStripeConfigured()) {
    throw new Error("Stripe API is not configured");
  }

  const page = await getStripeClient().invoices.list({
    status: "paid",
    created: { gte: window.startSeconds, lt: window.endSeconds },
    limit,
    ...(input.startingAfter ? { starting_after: input.startingAfter } : {}),
  });

  const rawInvoices: unknown[] = page.data;
  const subscriptionIds = [
    ...new Set(
      rawInvoices
        .map((raw) => normalizeStripePaidInvoice(raw)?.subscriptionId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const mappings = subscriptionIds.length
    ? await db
        .select({
          orgId: subscriptions.orgId,
          stripeSubscriptionId: subscriptions.stripeSubscriptionId,
          stripeCustomerId: subscriptions.stripeCustomerId,
        })
        .from(subscriptions)
        .where(inArray(subscriptions.stripeSubscriptionId, subscriptionIds))
    : [];

  const classification = classifyStripeInvoicePageForTenant({
    orgId: input.orgId,
    invoices: rawInvoices,
    mappings,
  });
  const lastObjectId = rawInvoices.length
    ? objectId(asRecord(rawInvoices[rawInvoices.length - 1])?.id)
    : null;
  const progress = resolveStripeBackfillPageProgress({
    previousCursor: input.startingAfter ?? null,
    hasMore: page.has_more,
    lastObjectId,
  });

  return {
    ...classification,
    sourceRecordsScanned: rawInvoices.length,
    pagesScanned: 1,
    nextCursor: progress.cursorAfter,
    paginationComplete: progress.paginationComplete,
    sourceSnapshotAt: new Date(),
  };
}
