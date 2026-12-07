import { createHash, randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import {
  db,
  growthRevenueReconciliationCheckpoints,
  growthRevenueReconciliationRuns,
  growthRevenueReconciliationSourceAdjustments,
} from "@nexora/database";
import type {
  ScanStripeRevenueAdjustmentPageResult,
  StripeRevenueAdjustmentSnapshot,
} from "./stripe-revenue-adjustment-scanner";
import type { StripeBackfillWindow } from "./stripe-backfill-core";
import { validateStripeBackfillPageSize } from "./stripe-backfill-core";

const MAX_WORKER_ATTEMPTS = 12;
const DEFAULT_LEASE_MS = 120_000;

function validOrgId(value: string): boolean {
  return /^org_[A-Za-z0-9]{1,120}$/.test(value);
}
function hashToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
function toWindow(start: Date, end: Date): StripeBackfillWindow {
  return { startSeconds: Math.floor(start.getTime() / 1000), endSeconds: Math.floor(end.getTime() / 1000) };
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
function toFailureCode(error: unknown): string {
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
  const rows = await db.execute(sql`
    SELECT org_id
    FROM growth_revenue_reconciliation_runs
    WHERE stream = 'revenue_adjustment'
      AND status IN ('queued', 'partial', 'running')
      AND (worker_lease_expires_at IS NULL OR worker_lease_expires_at <= now())
    GROUP BY org_id
    ORDER BY MIN(updated_at) ASC
    LIMIT ${limit}
  `);
  return (rows as unknown as Array<{ org_id: string }>).map((row) => row.org_id);
}

async function loadAdjustmentRun(runId: string, orgId: string) {
  const [run] = await db.select().from(growthRevenueReconciliationRuns).where(and(
    eq(growthRevenueReconciliationRuns.id, runId),
    eq(growthRevenueReconciliationRuns.orgId, orgId),
    eq(growthRevenueReconciliationRuns.stream, "revenue_adjustment"),
  )).limit(1);
  if (!run) return null;
  const [checkpoint] = await db.select().from(growthRevenueReconciliationCheckpoints).where(and(
    eq(growthRevenueReconciliationCheckpoints.orgId, orgId),
    eq(growthRevenueReconciliationCheckpoints.runId, runId),
    eq(growthRevenueReconciliationCheckpoints.stream, "revenue_adjustment"),
  )).limit(1);
  if (!checkpoint) throw new Error("reconciliation_checkpoint_missing");
  return {
    id: run.id,
    orgId: run.orgId,
    status: run.status as "queued" | "running" | "partial" | "completed" | "failed",
    window: toWindow(run.windowStart, run.windowEnd),
    paginationComplete: run.paginationComplete && checkpoint.paginationComplete,
    cursorAfter: checkpoint.cursorAfter,
    pagesScanned: checkpoint.pagesScanned,
    conflicts: run.conflicts,
    sourceSnapshotAt: run.sourceSnapshotAt,
  };
}

async function commitAdjustmentPage(input: {
  run: NonNullable<Awaited<ReturnType<typeof loadAdjustmentRun>>>;
  page: ScanStripeRevenueAdjustmentPageResult;
  leaseTokenHash: string;
}) {
  await db.transaction(async (tx) => {
    const [lockedRun] = await tx.select().from(growthRevenueReconciliationRuns).where(and(
      eq(growthRevenueReconciliationRuns.id, input.run.id),
      eq(growthRevenueReconciliationRuns.orgId, input.run.orgId),
      eq(growthRevenueReconciliationRuns.stream, "revenue_adjustment"),
    )).for("update").limit(1);
    if (!lockedRun || ["completed", "failed"].includes(lockedRun.status)) throw new Error("reconciliation_run_not_writable");
    if (lockedRun.workerLeaseTokenHash !== input.leaseTokenHash) throw new Error("reconciliation_worker_lease_lost");

    const [checkpoint] = await tx.select().from(growthRevenueReconciliationCheckpoints).where(and(
      eq(growthRevenueReconciliationCheckpoints.orgId, input.run.orgId),
      eq(growthRevenueReconciliationCheckpoints.runId, input.run.id),
      eq(growthRevenueReconciliationCheckpoints.stream, "revenue_adjustment"),
    )).for("update").limit(1);
    if (!checkpoint) throw new Error("reconciliation_checkpoint_missing");
    if (checkpoint.paginationComplete) throw new Error("reconciliation_checkpoint_terminal");
    if (checkpoint.cursorAfter !== input.run.cursorAfter || checkpoint.pagesScanned !== input.run.pagesScanned) {
      throw new Error("reconciliation_checkpoint_changed");
    }

    const existing = await tx.select().from(growthRevenueReconciliationSourceAdjustments).where(and(
      eq(growthRevenueReconciliationSourceAdjustments.orgId, input.run.orgId),
      eq(growthRevenueReconciliationSourceAdjustments.runId, input.run.id),
    ));
    const existingByKey = new Map(existing.map((row) => [row.adjustmentType + ":" + row.stripeObjectId, row]));
    const inserts = input.page.items.filter((item) => {
      const prior = existingByKey.get(item.adjustmentType + ":" + item.objectId);
      if (prior && !sameAdjustment(prior, item)) throw new Error("source_adjustment_replay_conflict");
      return !prior;
    });
    if (inserts.length) {
      await tx.insert(growthRevenueReconciliationSourceAdjustments).values(inserts.map((item) => ({
        orgId: input.run.orgId,
        runId: input.run.id,
        stripeObjectId: item.objectId,
        stripeInvoiceId: item.invoiceId,
        adjustmentType: item.adjustmentType,
        status: item.status,
        amountMinor: item.amountMinor,
        currency: item.currency,
        occurredAt: item.occurredAt,
        sourceSnapshotAt: input.page.sourceSnapshotAt,
      })));
    }

    const integrityIssues = input.page.skippedUnmappedCount + input.page.rejectedCount + input.page.currencyMismatchCount;
    const nextPages = checkpoint.pagesScanned + 1;
    const nextRecords = checkpoint.recordsScanned + input.page.sourceRecordsScanned;
    await tx.update(growthRevenueReconciliationCheckpoints).set({
      cursorAfter: input.page.nextCursor,
      pagesScanned: nextPages,
      recordsScanned: nextRecords,
      paginationComplete: input.page.paginationComplete,
      updatedAt: new Date(),
    }).where(eq(growthRevenueReconciliationCheckpoints.id, checkpoint.id));
    await tx.update(growthRevenueReconciliationRuns).set({
      status: "running",
      paginationComplete: input.page.paginationComplete,
      pagesScanned: nextPages,
      sourceRecordsScanned: nextRecords,
      conflicts: lockedRun.conflicts + integrityIssues,
      sourceSnapshotAt: lockedRun.sourceSnapshotAt ?? input.page.sourceSnapshotAt,
      startedAt: lockedRun.startedAt ?? new Date(),
      updatedAt: new Date(),
    }).where(eq(growthRevenueReconciliationRuns.id, input.run.id));
  });
}

async function compareAdjustmentInventory(input: {
  runId: string;
  orgId: string;
  window: StripeBackfillWindow;
}): Promise<StripeAdjustmentWorkerComparison> {
  const [row] = await db.execute(sql`
    WITH source_rows AS (
      SELECT adjustment_type, stripe_object_id, stripe_invoice_id, status, amount_minor, currency
      FROM growth_revenue_reconciliation_source_adjustments
      WHERE org_id = ${input.orgId} AND run_id = ${input.runId}
    ),
    local_window_objects AS (
      SELECT DISTINCT adjustment_type, stripe_object_id
      FROM growth_revenue_adjustments
      WHERE org_id = ${input.orgId}
        AND occurred_at >= ${new Date(input.window.startSeconds * 1000)}
        AND occurred_at < ${new Date(input.window.endSeconds * 1000)}
    ),
    local_candidates AS (
      SELECT a.*
      FROM growth_revenue_adjustments a
      WHERE a.org_id = ${input.orgId}
        AND (
          EXISTS (
            SELECT 1 FROM source_rows s
            WHERE s.adjustment_type = a.adjustment_type
              AND s.stripe_object_id = a.stripe_object_id
          )
          OR EXISTS (
            SELECT 1 FROM local_window_objects w
            WHERE w.adjustment_type = a.adjustment_type
              AND w.stripe_object_id = a.stripe_object_id
          )
        )
    ),
    local_latest AS (
      SELECT adjustment_type, stripe_object_id, MAX(occurred_at) AS latest_at
      FROM local_candidates
      GROUP BY adjustment_type, stripe_object_id
    ),
    local_rows AS (
      SELECT
        a.adjustment_type,
        a.stripe_object_id,
        CASE WHEN COUNT(DISTINCT a.stripe_invoice_id) = 1 THEN MIN(a.stripe_invoice_id) ELSE NULL END AS stripe_invoice_id,
        CASE WHEN COUNT(DISTINCT a.amount_minor) = 1 THEN MIN(a.amount_minor) ELSE NULL END AS amount_minor,
        CASE WHEN COUNT(DISTINCT a.currency) = 1 THEN MIN(a.currency) ELSE NULL END AS currency,
        CASE
          WHEN a.adjustment_type = 'refund' AND MAX(latest_refund_status.status) IS NOT NULL
            THEN MAX(latest_refund_status.status)
          WHEN COUNT(DISTINCT a.status) = 1 THEN MIN(a.status)
          ELSE 'ambiguous'
        END AS status
      FROM local_candidates a
      INNER JOIN local_latest latest
        ON latest.adjustment_type = a.adjustment_type
        AND latest.stripe_object_id = a.stripe_object_id
        AND latest.latest_at = a.occurred_at
      LEFT JOIN LATERAL (
        SELECT CASE
          WHEN COUNT(DISTINCT (e.status, e.stripe_invoice_id, e.amount_minor, e.currency)) = 1
            THEN MIN(e.status)
          ELSE 'ambiguous'
        END AS status
        FROM growth_revenue_refund_status_events e
        WHERE e.org_id = a.org_id
          AND e.stripe_object_id = a.stripe_object_id
          AND e.occurred_at = (
            SELECT MAX(latest_event.occurred_at)
            FROM growth_revenue_refund_status_events latest_event
            WHERE latest_event.org_id = a.org_id
              AND latest_event.stripe_object_id = a.stripe_object_id
          )
      ) latest_refund_status ON a.adjustment_type = 'refund'
      GROUP BY a.adjustment_type, a.stripe_object_id
    )
    SELECT
      count(*) FILTER (
        WHERE s.stripe_object_id IS NOT NULL AND l.stripe_object_id IS NOT NULL
          AND s.stripe_invoice_id = l.stripe_invoice_id
          AND s.status = l.status
          AND s.amount_minor = l.amount_minor
          AND s.currency = l.currency
      )::int AS local_records_matched,
      count(*) FILTER (WHERE s.stripe_object_id IS NOT NULL AND l.stripe_object_id IS NULL)::int AS missing_local_records,
      count(*) FILTER (WHERE s.stripe_object_id IS NULL AND l.stripe_object_id IS NOT NULL)::int AS unmatched_local_records,
      count(*) FILTER (
        WHERE s.stripe_object_id IS NOT NULL AND l.stripe_object_id IS NOT NULL
          AND (
            s.stripe_invoice_id IS DISTINCT FROM l.stripe_invoice_id OR
            s.status IS DISTINCT FROM l.status OR
            s.amount_minor IS DISTINCT FROM l.amount_minor OR
            s.currency IS DISTINCT FROM l.currency
          )
      )::int AS conflicts
    FROM source_rows s
    FULL OUTER JOIN local_rows l
      ON s.adjustment_type = l.adjustment_type AND s.stripe_object_id = l.stripe_object_id
  `);
  const result = row as unknown as Record<string, unknown> | undefined;
  const count = (value: unknown) => Number(value ?? 0);
  return {
    localRecordsMatched: count(result?.local_records_matched),
    missingLocalRecords: count(result?.missing_local_records),
    unmatchedLocalRecords: count(result?.unmatched_local_records),
    conflicts: count(result?.conflicts),
  };
}

async function completeAdjustmentRun(input: {
  run: NonNullable<Awaited<ReturnType<typeof loadAdjustmentRun>>>;
  comparison: StripeAdjustmentWorkerComparison;
  leaseTokenHash: string;
}) {
  const completedAt = new Date();
  await db.transaction(async (tx) => {
    const [lockedRun] = await tx.select().from(growthRevenueReconciliationRuns).where(and(
      eq(growthRevenueReconciliationRuns.id, input.run.id),
      eq(growthRevenueReconciliationRuns.orgId, input.run.orgId),
      eq(growthRevenueReconciliationRuns.stream, "revenue_adjustment"),
    )).for("update").limit(1);
    if (!lockedRun || ["completed", "failed"].includes(lockedRun.status)) throw new Error("reconciliation_run_not_writable");
    if (lockedRun.workerLeaseTokenHash !== input.leaseTokenHash) throw new Error("reconciliation_worker_lease_lost");
    if (!lockedRun.paginationComplete || !lockedRun.sourceSnapshotAt) throw new Error("reconciliation_source_not_complete");

    const [checkpoint] = await tx.select().from(growthRevenueReconciliationCheckpoints).where(and(
      eq(growthRevenueReconciliationCheckpoints.orgId, input.run.orgId),
      eq(growthRevenueReconciliationCheckpoints.runId, input.run.id),
      eq(growthRevenueReconciliationCheckpoints.stream, "revenue_adjustment"),
    )).for("update").limit(1);
    if (!checkpoint?.paginationComplete) throw new Error("reconciliation_checkpoint_not_complete");
    await tx.update(growthRevenueReconciliationRuns).set({
      status: "completed",
      paginationComplete: true,
      localRecordsMatched: input.comparison.localRecordsMatched,
      missingLocalRecords: input.comparison.missingLocalRecords,
      unmatchedLocalRecords: input.comparison.unmatchedLocalRecords,
      conflicts: input.comparison.conflicts + lockedRun.conflicts,
      comparisonCompletedAt: completedAt,
      finishedAt: completedAt,
      updatedAt: completedAt,
    }).where(eq(growthRevenueReconciliationRuns.id, input.run.id));
  });
}

async function recordAdjustmentFailure(input: {
  runId: string;
  orgId: string;
  leaseTokenHash: string;
  code: string;
}) {
  await db.transaction(async (tx) => {
    const [run] = await tx.select().from(growthRevenueReconciliationRuns).where(and(
      eq(growthRevenueReconciliationRuns.id, input.runId),
      eq(growthRevenueReconciliationRuns.orgId, input.orgId),
      eq(growthRevenueReconciliationRuns.stream, "revenue_adjustment"),
    )).for("update").limit(1);
    if (!run || ["completed", "failed"].includes(run.status) || run.workerLeaseTokenHash !== input.leaseTokenHash) return;
    await tx.update(growthRevenueReconciliationRuns).set({
      status: "partial",
      failedPages: run.failedPages + 1,
      failureCode: input.code,
      updatedAt: new Date(),
    }).where(eq(growthRevenueReconciliationRuns.id, input.runId));
  });
}

/** Claims one revenue_adjustment run and processes no more than one page. */
export async function runOneStripeAdjustmentWorkerJob(
  input: RunOneStripeAdjustmentWorkerJobInput,
): Promise<RunOneStripeAdjustmentWorkerJobResult> {
  const { pageSize, leaseDurationMs } = validateStripeAdjustmentWorkerInput(input);
  const leaseTokenHash = hashToken(randomUUID());
  const leaseExpiresAt = new Date(Date.now() + leaseDurationMs);

  await db.execute(sql`
    UPDATE growth_revenue_reconciliation_runs
    SET status = 'failed', finished_at = now(), failure_code = 'worker_attempts_exhausted',
        worker_lease_token_hash = NULL, worker_lease_expires_at = NULL, updated_at = now()
    WHERE org_id = ${input.orgId} AND stream = 'revenue_adjustment'
      AND status IN ('queued', 'partial', 'running')
      AND worker_attempts >= ${MAX_WORKER_ATTEMPTS}
      AND (worker_lease_expires_at IS NULL OR worker_lease_expires_at <= now())
  `);
  const rows = await db.execute(sql`
    WITH candidate AS (
      SELECT id FROM growth_revenue_reconciliation_runs
      WHERE org_id = ${input.orgId} AND stream = 'revenue_adjustment'
        AND status IN ('queued', 'partial', 'running')
        AND worker_attempts < ${MAX_WORKER_ATTEMPTS}
        AND (worker_lease_expires_at IS NULL OR worker_lease_expires_at <= now())
      ORDER BY created_at ASC FOR UPDATE SKIP LOCKED LIMIT 1
    )
    UPDATE growth_revenue_reconciliation_runs AS run
    SET status = 'running', worker_lease_token_hash = ${leaseTokenHash},
        worker_lease_expires_at = ${leaseExpiresAt},
        worker_attempts = run.worker_attempts + 1, updated_at = now()
    FROM candidate
    WHERE run.id = candidate.id AND run.org_id = ${input.orgId}
    RETURNING run.id
  `);
  const claimed = rows[0] as { id?: string } | undefined;
  if (!claimed?.id) return { claimed: false };

  let pageCommitted = false;
  let paginationComplete = false;
  try {
    const run = await loadAdjustmentRun(claimed.id, input.orgId);
    if (!run) throw new Error("reconciliation_run_not_found");
    if (["completed", "failed"].includes(run.status)) throw new Error("reconciliation_run_is_terminal");

    paginationComplete = run.paginationComplete;
    if (!run.paginationComplete) {
      const page = await input.scanPage({
        orgId: run.orgId, window: run.window,
        startingAfter: run.cursorAfter, pageSize,
      });
      validatePage(page, run.cursorAfter);
      if (run.sourceSnapshotAt && page.sourceSnapshotAt < run.sourceSnapshotAt) {
        throw new Error("source_snapshot_regression");
      }
      if (page.items.some((item) => {
        const seconds = Math.floor(item.occurredAt.getTime() / 1000);
        return seconds < run.window.startSeconds || seconds >= run.window.endSeconds;
      })) throw new Error("adjustment_outside_scan_window");
      await commitAdjustmentPage({ run, page, leaseTokenHash });
      pageCommitted = true;
      paginationComplete = page.paginationComplete;
      if (!page.paginationComplete) {
        return {
          claimed: true, runId: run.id, status: "running",
          pageCommitted: true, paginationComplete: false,
          comparison: null, coverageCertified: false,
        };
      }
    }

    const refreshedRun = await loadAdjustmentRun(claimed.id, input.orgId);
    if (!refreshedRun || !refreshedRun.paginationComplete) throw new Error("terminal_checkpoint_not_persisted");
    const comparison = await compareAdjustmentInventory({
      runId: refreshedRun.id, orgId: refreshedRun.orgId, window: refreshedRun.window,
    });
    await completeAdjustmentRun({ run: refreshedRun, comparison, leaseTokenHash });
    return {
      claimed: true, runId: refreshedRun.id, status: "completed",
      pageCommitted, paginationComplete: true,
      comparison: { ...comparison, conflicts: comparison.conflicts + refreshedRun.conflicts },
      coverageCertified: false,
    };
  } catch (error) {
    await recordAdjustmentFailure({
      runId: claimed.id, orgId: input.orgId,
      leaseTokenHash, code: toFailureCode(error),
    });
    return {
      claimed: true, runId: claimed.id, status: "partial",
      pageCommitted, paginationComplete,
      comparison: null, coverageCertified: false,
    };
  } finally {
    await db.execute(sql`
      UPDATE growth_revenue_reconciliation_runs
      SET worker_lease_token_hash = NULL, worker_lease_expires_at = NULL, updated_at = now()
      WHERE id = ${claimed.id} AND org_id = ${input.orgId}
        AND stream = 'revenue_adjustment'
        AND status IN ('queued', 'partial', 'running')
        AND worker_lease_token_hash = ${leaseTokenHash}
    `);
  }
}
