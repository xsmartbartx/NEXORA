import {
  canCertifyStripeBackfillCoverage,
  type StripeBackfillWindow,
} from "./stripe-backfill-core";
import type {
  ScanStripePaidInvoicePageResult,
  StripePaidInvoiceSnapshot,
} from "./stripe-invoice-scanner";

export interface StripeInvoiceWorkerRun {
  id: string;
  orgId: string;
  status: "queued" | "running" | "partial" | "completed" | "failed";
  window: StripeBackfillWindow;
  paginationComplete: boolean;
  cursorAfter: string | null;
  pagesScanned: number;
  sourceRecordsScanned: number;
  sourceIntegrityIssueCount: number;
  sourceSnapshotAt: Date | null;
}
export interface StripeInvoiceComparison {
  localRecordsMatched: number;
  missingLocalRecords: number;
  unmatchedLocalRecords: number;
  conflicts: number;
}
export interface StripeInvoiceWorkerResult {
  runId: string;
  status: "running" | "partial" | "completed";
  pageCommitted: boolean;
  paginationComplete: boolean;
  comparison: StripeInvoiceComparison | null;
  coverageCertified: boolean;
}
export interface StripeInvoiceWorkerPorts {
  loadRun(runId: string, orgId: string): Promise<StripeInvoiceWorkerRun | null>;
  scanPage(input: {
    orgId: string;
    window: StripeBackfillWindow;
    startingAfter: string | null;
    pageSize: number;
  }): Promise<ScanStripePaidInvoicePageResult>;
  /** Must atomically stage immutable facts and advance the checkpoint/counters. */
  commitPage(input: {
    run: StripeInvoiceWorkerRun;
    page: ScanStripePaidInvoicePageResult;
  }): Promise<void>;
  compareCompleteInventory(input: { run: StripeInvoiceWorkerRun }): Promise<StripeInvoiceComparison>;
  completeRun(input: {
    run: StripeInvoiceWorkerRun;
    comparison: StripeInvoiceComparison;
    sourceSnapshotAt: Date;
    comparisonCompletedAt: Date;
  }): Promise<void>;
  recordFailure(input: { run: StripeInvoiceWorkerRun; failureCode: string }): Promise<void>;
}
function validCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}
function validatePage(page: ScanStripePaidInvoicePageResult, previousCursor: string | null): void {
  if (
    page.pagesScanned !== 1 ||
    !validCount(page.sourceRecordsScanned) ||
    !validCount(page.skippedOtherTenantCount) ||
    !validCount(page.skippedUnmappedCount) ||
    !validCount(page.rejectedCount) ||
    !validCount(page.customerMismatchCount) ||
    page.sourceRecordsScanned !== page.items.length + page.skippedOtherTenantCount + page.skippedUnmappedCount + page.rejectedCount + page.customerMismatchCount ||
    !(page.sourceSnapshotAt instanceof Date) ||
    !Number.isFinite(page.sourceSnapshotAt.getTime())
  ) throw new Error("invalid_source_page");
  if (page.paginationComplete) {
    if (page.nextCursor !== null) throw new Error("invalid_terminal_cursor");
  } else if (!page.nextCursor || page.nextCursor === previousCursor || page.nextCursor.length > 255) {
    throw new Error("invalid_checkpoint_progress");
  }
  const ids = new Set<string>();
  for (const item of page.items) {
    if (
      !item.invoiceId || !item.subscriptionId || !validCount(item.amountPaidMinor) ||
      !/^[a-z]{3}$/.test(item.currency) ||
      !(item.invoiceCreatedAt instanceof Date) || !(item.paidAt instanceof Date) ||
      !Number.isFinite(item.invoiceCreatedAt.getTime()) ||
      !Number.isFinite(item.paidAt.getTime()) || ids.has(item.invoiceId)
    ) throw new Error("invalid_source_invoice_fact");
    ids.add(item.invoiceId);
  }
}
/** Executes one bounded worker tick; it never drains unbounded Stripe history. */
export async function runStripeInvoiceReconciliationWorkerTick(input: {
  runId: string;
  orgId: string;
  pageSize?: number;
  ports: StripeInvoiceWorkerPorts;
}): Promise<StripeInvoiceWorkerResult> {
  const pageSize = input.pageSize ?? 100;
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) throw new Error("invalid_page_size");
  const run = await input.ports.loadRun(input.runId, input.orgId);
  if (!run) throw new Error("reconciliation_run_not_found");
  if (run.status === "completed" || run.status === "failed") throw new Error("reconciliation_run_is_terminal");

  let completedRun = run;
  if (!run.paginationComplete) {
    try {
      const page = await input.ports.scanPage({
        orgId: run.orgId, window: run.window, startingAfter: run.cursorAfter, pageSize,
      });
      validatePage(page, run.cursorAfter);
      if (run.sourceSnapshotAt && page.sourceSnapshotAt < run.sourceSnapshotAt) throw new Error("source_snapshot_regression");
      if (page.items.some((item) => {
        const createdSeconds = Math.floor(item.invoiceCreatedAt.getTime() / 1000);
        return createdSeconds < run.window.startSeconds || createdSeconds >= run.window.endSeconds;
      })) throw new Error("invoice_outside_scan_window");
      await input.ports.commitPage({ run, page });
      if (!page.paginationComplete) {
        return {
          runId: run.id, status: "running", pageCommitted: true,
          paginationComplete: false, comparison: null, coverageCertified: false,
        };
      }
      const refreshedRun = await input.ports.loadRun(input.runId, input.orgId);
      if (!refreshedRun || !refreshedRun.paginationComplete) throw new Error("terminal_checkpoint_not_persisted");
      completedRun = refreshedRun;
    } catch (error) {
      const failureCode = error instanceof Error && /^[a-z0-9_:-]{1,80}$/.test(error.message)
        ? error.message : "stripe_page_processing_failed";
      await input.ports.recordFailure({ run, failureCode });
      return {
        runId: run.id, status: "partial", pageCommitted: false,
        paginationComplete: false, comparison: null, coverageCertified: false,
      };
    }
  }

  const comparison = await input.ports.compareCompleteInventory({ run: completedRun });
  const comparisonCompletedAt = new Date();
  const sourceSnapshotAt = completedRun.sourceSnapshotAt;
  if (!(sourceSnapshotAt instanceof Date) || !Number.isFinite(sourceSnapshotAt.getTime())) {
    throw new Error("source_snapshot_missing");
  }
  const effectiveComparison = {
    ...comparison,
    conflicts: comparison.conflicts + completedRun.sourceIntegrityIssueCount,
  };
  await input.ports.completeRun({ run: completedRun, comparison: effectiveComparison, sourceSnapshotAt, comparisonCompletedAt });
  const coverageCertified = canCertifyStripeBackfillCoverage({
    status: "completed", paginationComplete: true, sourceSnapshotAt,
    comparisonCompletedAt, ...effectiveComparison, failedPages: 0,
  });
  return {
    runId: completedRun.id, status: "completed", pageCommitted: !run.paginationComplete,
    paginationComplete: true, comparison: effectiveComparison, coverageCertified,
  };
}
export type { StripePaidInvoiceSnapshot };
