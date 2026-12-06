export type StripeBackfillStream = "invoice_paid" | "revenue_adjustment";
export type StripeBackfillRunStatus = "queued" | "running" | "partial" | "completed" | "failed";

export interface StripeBackfillWindow {
  startSeconds: number;
  endSeconds: number;
}

export interface StripeBackfillPageProgress {
  previousCursor: string | null;
  hasMore: boolean;
  lastObjectId: string | null;
}

export const STRIPE_BACKFILL_MAX_PAGE_SIZE = 100;
export const STRIPE_BACKFILL_MAX_WINDOW_SECONDS = 31 * 24 * 60 * 60;

export function validateStripeBackfillWindow(window: StripeBackfillWindow): StripeBackfillWindow {
  const { startSeconds, endSeconds } = window;
  if (!Number.isSafeInteger(startSeconds) || !Number.isSafeInteger(endSeconds) ||
      startSeconds < 0 || endSeconds <= startSeconds ||
      endSeconds - startSeconds > STRIPE_BACKFILL_MAX_WINDOW_SECONDS) {
    throw new Error("Invalid Stripe backfill window");
  }
  return window;
}

export function validateStripeBackfillPageSize(pageSize: number): number {
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > STRIPE_BACKFILL_MAX_PAGE_SIZE) {
    throw new Error("Invalid Stripe backfill page size");
  }
  return pageSize;
}

/** A page marked has_more must advance to a new cursor before it is checkpointed. */
export function resolveStripeBackfillPageProgress(
  input: StripeBackfillPageProgress,
): { cursorAfter: string | null; paginationComplete: boolean } {
  if (!input.hasMore) return { cursorAfter: null, paginationComplete: true };
  const cursor = input.lastObjectId;
  if (typeof cursor !== "string" || cursor.length < 1 || cursor.length > 255 ||
      cursor === input.previousCursor) {
    throw new Error("Stripe backfill cursor did not advance");
  }
  return { cursorAfter: cursor, paginationComplete: false };
}

export interface StripeBackfillCertificationInput {
  status: StripeBackfillRunStatus;
  paginationComplete: boolean;
  sourceSnapshotAt: Date | null;
  comparisonCompletedAt: Date | null;
  missingLocalRecords: number;
  unmatchedLocalRecords: number;
  conflicts: number;
  failedPages: number;
}

/** Coverage requires a completed full scan and a clean local comparison. */
export function canCertifyStripeBackfillCoverage(
  input: StripeBackfillCertificationInput,
): boolean {
  const counts = [input.missingLocalRecords, input.unmatchedLocalRecords, input.conflicts, input.failedPages];
  return input.status === "completed" &&
    input.paginationComplete &&
    input.sourceSnapshotAt instanceof Date && Number.isFinite(input.sourceSnapshotAt.getTime()) &&
    input.comparisonCompletedAt instanceof Date && Number.isFinite(input.comparisonCompletedAt.getTime()) &&
    counts.every((count) => Number.isSafeInteger(count) && count === 0);
}
