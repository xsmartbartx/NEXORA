import { createHash, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  db,
  growthRevenueAdjustments,
  growthRevenueReconciliationCheckpoints,
  growthRevenueReconciliationRuns,
  growthRevenueReconciliationSourceAdjustments,
} from "@nexora/database";
import type {
  ScanStripeRevenueAdjustmentPageResult,
  StripeRevenueAdjustmentSnapshot,
} from "./stripe-revenue-adjustment-scanner";
import type { StripeBackfillWindow } from "./stripe-backfill-core";
import { validateStripeBackfillPageSize, validateStripeBackfillWindow } from "./stripe-backfill-core";

const MAX_WORKER_ATTEMPTS = 12;
const DEFAULT_LEASE_MS = 120_000;

function validOrgId(value: string): boolean {
  return /^org_[A-Za-z0-9]{1,120}$/.test(value);
}
function hashToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
function toWindow(start: Date, end: Date): StripeBackfillWindow {
  return {
    startSeconds: Math.floor(start.getTime() / 1000),
    endSeconds: Math.floor(end.getTime() / 1000),
  };
}
function validCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}
function sameInstant(a: Date, b: Date): boolean {
  return a.getTime() === b.getTime();
}
function sameAdjustment(
  existing: typeof growthRevenueReconciliationSourceAdjustments.$inferSelect,
  incoming: StripeRevenueAdjustmentSnapshot,
): boolean {
  return existing.stripeInvoiceId === incoming.invoiceId &&
    existing.status === incoming.status &&
    existing.amountMinor === incoming.amountMinor &&
    existing.currency === incoming.currency &&
    sameInstant(existing.occurredAt, incoming.occurredAt);
}
function validatePage(page: ScanStripeRevenueAdjustmentPageResult, previousCursor: string | null): void {
  if (
    page.pagesScanned !== 1 ||
    !validCount(page.sourceRecordsScanned) ||
    !validCount(page.skippedOtherTenantCount) ||
    !validCount(page.skippedUnmappedCount) ||
    !validCount(page.rejectedCount) ||
    !validCount(page.currencyMismatchCount) ||
    page.sourceRecordsScanned !== page.items.length + page.skippedOtherTenantCount +
      page.skippedUnmappedCount + page.rejectedCount + page.currencyMismatchCount ||
    !(page.sourceSnapshotAt instanceof Date) ||
    !Number.isFinite(page.sourceSnapshotAt.getTime())
  ) throw new Error("invalid_adjustment_source_page");
  if (page.paginationComplete) {
    if (page.nextCursor !== null) throw new Error("invalid_adjustment_terminal_cursor");
  } else if (!page.nextCursor || page.nextCursor === previousCursor || page.nextCursor.length > 2048) {
    throw new Error("invalid_adjustment_checkpoint_progress");
  }
  const ids = new Set<string>();
  for (const item of page.items) {
    const key = item.adjustmentType + ":" + item.objectId;
    if (
      !item.objectId || !item.invoiceId ||
      !["refund", "credit_note"].includes(item.adjustmentType) ||
      !["pending", "succeeded", "failed", "canceled", "requires_action", "issued", "void"].includes(item.status) ||
      !validCount(item.amountMinor) || !/^[a-z]{3}$/.test(item.currency) ||
      !(item.occurredAt instanceof Date) || !Number.isFinite(item.occurredAt.getTime()) ||
      ids.has(key)
    ) throw new Error("invalid_adjustment_source_fact");
    ids.add(key);
  }
}
function failureCode(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  return /^[a-z0-9_:-]{1,80}$/.test(message) ? message : "adjustment_worker_failed";
}

export interface StripeAdjustmentWorkerPageInput {
  orgId: string;
  window: StripeBackfillWindow;
  startingAfter: string | null;
  pageSize: number;
}
export interface RunOneStripeAdjustmentWorkerJobInput {
  /** Organisation comes only from trusted internal scheduler discovery. */
  orgId: string;
  pageSize?: number;
  leaseDurationMs?: number;
  scanPage(input: StripeAdjustmentWorkerPageInput): Promise<ScanStripeRevenueAdjustmentPageResult>;
}
export type StripeAdjustmentWorkerComparison = {
  localRecordsMatched: number;
  missingLocalRecords: number;
  unmatchedLocalRecords: number;
  conflicts: number;
};
export type RunOneStripeAdjustmentWorkerJobResult =
  | { claimed: false }
  | {
      claimed: true;
      runId: string;
      status: "running" | "partial" | "completed";
      pageCommitted: boolean;
      paginationComplete: boolean;
      comparison: StripeAdjustmentWorkerComparison | null;
      coverageCertified: false;
    };

export function validateStripeAdjustmentWorkerInput(input: {
  orgId: string;
  pageSize?: number;
  leaseDurationMs?: number;
}): { pageSize: number; leaseDurationMs: number } {
  if (!validOrgId(input.orgId)) throw new Error("invalid_worker_org");
  const pageSize = validateStripeBackfillPageSize(input.pageSize ?? 100);
  const leaseDurationMs = input.leaseDurationMs ?? DEFAULT_LEASE_MS;
  if (!Number.isSafeInteger(leaseDurationMs) || leaseDurationMs < 30_000 || leaseDurationMs > 900_000) {
    throw new Error("invalid_worker_lease_duration");
  }
  return { pageSize, leaseDurationMs };
}

/** Finds eligible revenue_adjustment tenants without accepting tenant IDs from a caller. */
export async function listRunnableStripeAdjustmentWorkerOrganisations(limit = 25): Promise<string[]> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new Error("invalid_worker_organisation_limit");
  }
  const rows = await db.execute(sqlRunnableAdjustmentOrganisations(limit));
  return (rows as unknown as Array<{ org_id: string }>).map((row) => row.org_id);
}
function sqlRunnableAdjustmentOrganisations(limit: number) {
  // Kept as a tiny helper so the tenant discovery query remains parameterized.
  return importSql`SELECT org_id
    FROM growth_revenue_reconciliation_runs
    WHERE stream = 'revenue_adjustment'
      AND status IN ('queued', 'partial', 'running')
      AND (worker_lease_expires_at IS NULL OR worker_lease_expires_at <= now())
    GROUP BY org_id
    ORDER BY MIN(updated_at) ASC
    LIMIT ${limit}`;
}
