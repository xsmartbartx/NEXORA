import { describe, expect, it, vi } from "vitest";
import {
  runStripeInvoiceReconciliationWorkerTick,
  type StripeInvoiceWorkerPorts,
  type StripeInvoiceWorkerRun,
} from "./stripe-reconciliation-worker-core";
import type { ScanStripePaidInvoicePageResult } from "./stripe-invoice-scanner";

const run: StripeInvoiceWorkerRun = {
  id: "run_1", orgId: "org_1", status: "running",
  window: { startSeconds: 1_790_000_000, endSeconds: 1_790_086_400 },
  paginationComplete: false, cursorAfter: "in_previous", pagesScanned: 2, sourceRecordsScanned: 200, sourceIntegrityIssueCount: 0,\n  sourceSnapshotAt: new Date(1_790_000_030_000),
};
const page = (overrides: Partial<ScanStripePaidInvoicePageResult> = {}): ScanStripePaidInvoicePageResult => ({
  items: [{
    invoiceId: "in_201", subscriptionId: "sub_1", amountPaidMinor: 1200, currency: "usd",
    billingReason: "subscription_cycle", invoiceCreatedAt: new Date(1_790_000_010_000),
    paidAt: new Date(1_790_000_020_000),
  }],
  skippedOtherTenantCount: 0, skippedUnmappedCount: 0, rejectedCount: 0,
  customerMismatchCount: 0, sourceRecordsScanned: 1, pagesScanned: 1,
  nextCursor: null, paginationComplete: true, sourceSnapshotAt: new Date(1_790_000_030_000),
  ...overrides,
});
function ports(overrides: Partial<StripeInvoiceWorkerPorts> = {}): StripeInvoiceWorkerPorts {
  return {
    loadRun: vi.fn().mockImplementationOnce(async () => run).mockImplementation(async () => ({\n      ...run, paginationComplete: true, sourceSnapshotAt: page().sourceSnapshotAt,\n    })), scanPage: vi.fn(async () => page()),
    commitPage: vi.fn(async () => undefined),
    compareCompleteInventory: vi.fn(async () => ({
      localRecordsMatched: 1, missingLocalRecords: 0, unmatchedLocalRecords: 0, conflicts: 0,
    })),
    completeRun: vi.fn(async () => undefined), recordFailure: vi.fn(async () => undefined),
    ...overrides,
  };
}
describe("Stripe invoice reconciliation worker tick", () => {
  it("commits one page and does not drain remaining history", async () => {
    const p = ports({ scanPage: vi.fn(async () => page({ paginationComplete: false, nextCursor: "in_201" })) });
    const result = await runStripeInvoiceReconciliationWorkerTick({ runId: run.id, orgId: run.orgId, ports: p });
    expect(p.scanPage).toHaveBeenCalledTimes(1);
    expect(p.commitPage).toHaveBeenCalledTimes(1);
    expect(p.compareCompleteInventory).not.toHaveBeenCalled();
    expect(result.status).toBe("running");
    expect(result.coverageCertified).toBe(false);
  });
  it("compares only after terminal page commit but does not certify unstable source snapshots", async () => {
    const p = ports();
    const result = await runStripeInvoiceReconciliationWorkerTick({ runId: run.id, orgId: run.orgId, ports: p });
    expect(p.commitPage).toHaveBeenCalledTimes(1);
    expect(p.compareCompleteInventory).toHaveBeenCalledTimes(1);
    expect(p.completeRun).toHaveBeenCalledTimes(1);
    expect(result.status).toBe("completed");
    expect(result.coverageCertified).toBe(false);
  });
  it("does not certify coverage when discrepancies exist", async () => {
    const p = ports({ compareCompleteInventory: vi.fn(async () => ({
      localRecordsMatched: 0, missingLocalRecords: 1, unmatchedLocalRecords: 0, conflicts: 0,
    })) });
    const result = await runStripeInvoiceReconciliationWorkerTick({ runId: run.id, orgId: run.orgId, ports: p });
    expect(result.status).toBe("completed");
    expect(result.coverageCertified).toBe(false);
  });
  it("does not certify coverage when prior source classification issues exist", async () => {
    const p = ports({
      loadRun: vi.fn().mockResolvedValueOnce(run).mockResolvedValue({
        ...run, paginationComplete: true, sourceIntegrityIssueCount: 2,
      }),
    });
    const result = await runStripeInvoiceReconciliationWorkerTick({ runId: run.id, orgId: run.orgId, ports: p });
    expect(result.coverageCertified).toBe(false);
    expect(result.comparison?.conflicts).toBe(2);
  });
  it("preserves checkpoint when page persistence fails", async () => {
    const p = ports({ commitPage: vi.fn(async () => { throw new Error("db_write_failed"); }) });
    const result = await runStripeInvoiceReconciliationWorkerTick({ runId: run.id, orgId: run.orgId, ports: p });
    expect(p.recordFailure).toHaveBeenCalledWith({ run, failureCode: "db_write_failed" });
    expect(result.status).toBe("partial");
    expect(result.pageCommitted).toBe(false);
  });
  it("rejects a repeated cursor without persisting the page", async () => {
    const p = ports({ scanPage: vi.fn(async () => page({ paginationComplete: false, nextCursor: run.cursorAfter })) });
    const result = await runStripeInvoiceReconciliationWorkerTick({ runId: run.id, orgId: run.orgId, ports: p });
    expect(p.commitPage).not.toHaveBeenCalled();
    expect(p.recordFailure).toHaveBeenCalled();
    expect(result.coverageCertified).toBe(false);
  });
  it("refuses to process a terminal run", async () => {
    const p = ports({ loadRun: vi.fn(async () => ({ ...run, status: "completed" as const })) });
    await expect(runStripeInvoiceReconciliationWorkerTick({ runId: run.id, orgId: run.orgId, ports: p }))
      .rejects.toThrow("reconciliation_run_is_terminal");
  });
});
