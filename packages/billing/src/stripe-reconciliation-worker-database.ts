import { and, eq, inArray, sql } from "drizzle-orm";
import {
  db,
  growthRevenueEvents,
  growthRevenueReconciliationCheckpoints,
  growthRevenueReconciliationRuns,
  growthRevenueReconciliationSourceInvoices,
} from "@nexora/database";
import type {
  ScanStripePaidInvoicePageResult,
  StripePaidInvoiceSnapshot,
} from "./stripe-invoice-scanner";
import type {
  StripeInvoiceComparison,
  StripeInvoiceWorkerPorts,
  StripeInvoiceWorkerRun,
} from "./stripe-reconciliation-worker-core";
import type { StripeBackfillWindow } from "./stripe-backfill-core";

function sameInstant(left: Date, right: Date): boolean {
  return left.getTime() === right.getTime();
}
function sameInvoice(
  existing: typeof growthRevenueReconciliationSourceInvoices.$inferSelect,
  incoming: StripePaidInvoiceSnapshot,
): boolean {
  return existing.stripeSubscriptionId === incoming.subscriptionId &&
    existing.amountPaidMinor === incoming.amountPaidMinor &&
    existing.currency === incoming.currency &&
    existing.billingReason === incoming.billingReason &&
    sameInstant(existing.invoiceCreatedAt, incoming.invoiceCreatedAt) &&
    sameInstant(existing.paidAt, incoming.paidAt);
}
function toWindow(start: Date, end: Date): StripeBackfillWindow {
  return {
    startSeconds: Math.floor(start.getTime() / 1000),
    endSeconds: Math.floor(end.getTime() / 1000),
  };
}
function asDate(value: unknown): Date {
  return value instanceof Date ? value : new Date(String(value));
}

export interface StripeInvoiceWorkerAdapterOptions {
  leaseTokenHash?: string;
  /** Must be supplied by a trusted internal worker, never from browser input. */
  scanPage(input: {
    orgId: string;
    window: StripeBackfillWindow;
    startingAfter: string | null;
    pageSize: number;
  }): Promise<ScanStripePaidInvoicePageResult>;
}

/**
 * Concrete PostgreSQL/Drizzle ports for the invoice worker. Every database
 * operation is tenant- and run-scoped. Revenue ledger rows are read-only.
 */
export function createStripeInvoiceWorkerDatabasePorts(
  options: StripeInvoiceWorkerAdapterOptions,
): StripeInvoiceWorkerPorts {
  return {
    async loadRun(runId, orgId) {
      const [run] = await db.select().from(growthRevenueReconciliationRuns)
        .where(and(
          eq(growthRevenueReconciliationRuns.id, runId),
          eq(growthRevenueReconciliationRuns.orgId, orgId),
          eq(growthRevenueReconciliationRuns.stream, "invoice_paid"),
        )).limit(1);
      if (!run) return null;
      const [checkpoint] = await db.select().from(growthRevenueReconciliationCheckpoints)
        .where(and(
          eq(growthRevenueReconciliationCheckpoints.orgId, orgId),
          eq(growthRevenueReconciliationCheckpoints.runId, runId),
          eq(growthRevenueReconciliationCheckpoints.stream, "invoice_paid"),
        )).limit(1);
      if (!checkpoint) throw new Error("reconciliation_checkpoint_missing");
      return {
        id: run.id,
        orgId: run.orgId,
        status: run.status as StripeInvoiceWorkerRun["status"],
        window: toWindow(run.windowStart, run.windowEnd),
        paginationComplete: run.paginationComplete && checkpoint.paginationComplete,
        cursorAfter: checkpoint.cursorAfter,
        pagesScanned: run.pagesScanned,
        sourceRecordsScanned: run.sourceRecordsScanned,
        sourceIntegrityIssueCount: run.conflicts,
        sourceSnapshotAt: run.sourceSnapshotAt,
      };
    },

    scanPage: options.scanPage,

    async commitPage({ run, page }) {
      await db.transaction(async (tx) => {
        const [lockedRun] = await tx.select().from(growthRevenueReconciliationRuns)
          .where(and(
            eq(growthRevenueReconciliationRuns.id, run.id),
            eq(growthRevenueReconciliationRuns.orgId, run.orgId),
            eq(growthRevenueReconciliationRuns.stream, "invoice_paid"),
          )).for("update").limit(1);
        if (!lockedRun || lockedRun.status === "completed" || lockedRun.status === "failed") {
          throw new Error("reconciliation_run_not_writable");
        }
        if (options.leaseTokenHash && lockedRun.workerLeaseTokenHash !== options.leaseTokenHash) {
          throw new Error("reconciliation_worker_lease_lost");
        }
        const [checkpoint] = await tx.select().from(growthRevenueReconciliationCheckpoints)
          .where(and(
            eq(growthRevenueReconciliationCheckpoints.orgId, run.orgId),
            eq(growthRevenueReconciliationCheckpoints.runId, run.id),
            eq(growthRevenueReconciliationCheckpoints.stream, "invoice_paid"),
          )).for("update").limit(1);
        if (!checkpoint) throw new Error("reconciliation_checkpoint_missing");
        if (checkpoint.paginationComplete) throw new Error("reconciliation_checkpoint_terminal");
        if (checkpoint.cursorAfter !== run.cursorAfter ||
            checkpoint.pagesScanned !== run.pagesScanned) {
          throw new Error("reconciliation_checkpoint_changed");
        }

        const invoiceIds = page.items.map((item) => item.invoiceId);
        const existing = invoiceIds.length
          ? await tx.select().from(growthRevenueReconciliationSourceInvoices).where(and(
              eq(growthRevenueReconciliationSourceInvoices.orgId, run.orgId),
              eq(growthRevenueReconciliationSourceInvoices.runId, run.id),
              inArray(growthRevenueReconciliationSourceInvoices.stripeInvoiceId, invoiceIds),
            ))
          : [];
        const existingById = new Map(existing.map((row) => [row.stripeInvoiceId, row]));
        const inserts = page.items.filter((item) => {
          const prior = existingById.get(item.invoiceId);
          if (prior && !sameInvoice(prior, item)) {
            throw new Error("source_invoice_replay_conflict");
          }
          return !prior;
        });
        if (inserts.length) {
          await tx.insert(growthRevenueReconciliationSourceInvoices).values(
            inserts.map((item) => ({
              orgId: run.orgId,
              runId: run.id,
              stripeInvoiceId: item.invoiceId,
              stripeSubscriptionId: item.subscriptionId,
              amountPaidMinor: item.amountPaidMinor,
              currency: item.currency,
              billingReason: item.billingReason,
              invoiceCreatedAt: item.invoiceCreatedAt,
              paidAt: item.paidAt,
              sourceSnapshotAt: page.sourceSnapshotAt,
            })),
          );
        }

        const integrityIssues =
          page.skippedUnmappedCount + page.rejectedCount + page.customerMismatchCount;
        const nextPages = checkpoint.pagesScanned + 1;
        const nextRecords = checkpoint.recordsScanned + page.sourceRecordsScanned;
        await tx.update(growthRevenueReconciliationCheckpoints).set({
          cursorAfter: page.nextCursor,
          pagesScanned: nextPages,
          recordsScanned: nextRecords,
          paginationComplete: page.paginationComplete,
          updatedAt: new Date(),
        }).where(eq(growthRevenueReconciliationCheckpoints.id, checkpoint.id));

        await tx.update(growthRevenueReconciliationRuns).set({
          status: "running",
          paginationComplete: page.paginationComplete,
          pagesScanned: nextPages,
          sourceRecordsScanned: nextRecords,
          conflicts: lockedRun.conflicts + integrityIssues,
          sourceSnapshotAt: lockedRun.sourceSnapshotAt ?? page.sourceSnapshotAt,
          startedAt: lockedRun.startedAt ?? new Date(),
          updatedAt: new Date(),
        }).where(eq(growthRevenueReconciliationRuns.id, run.id));
      });
    },

    async compareCompleteInventory({ run }): Promise<StripeInvoiceComparison> {
      const [row] = await db.execute(sql`
        WITH source_rows AS (
          SELECT stripe_invoice_id, stripe_subscription_id, amount_paid_minor,
                 currency, invoice_created_at, paid_at
          FROM growth_revenue_reconciliation_source_invoices
          WHERE org_id = ${run.orgId} AND run_id = ${run.id}
        ),
        local_rows AS (
          SELECT stripe_invoice_id, stripe_subscription_id, amount_paid_minor,
                 currency, invoice_created_at, paid_at
          FROM growth_revenue_events
          WHERE org_id = ${run.orgId}
            AND invoice_created_at >= ${new Date(run.window.startSeconds * 1000)}
            AND invoice_created_at < ${new Date(run.window.endSeconds * 1000)}
        )
        SELECT
          count(*) FILTER (
            WHERE s.stripe_invoice_id IS NOT NULL AND l.stripe_invoice_id IS NOT NULL
              AND s.stripe_subscription_id = l.stripe_subscription_id
              AND s.amount_paid_minor = l.amount_paid_minor
              AND s.currency = l.currency
              AND s.invoice_created_at = l.invoice_created_at
              AND s.paid_at = l.paid_at
          )::int AS local_records_matched,
          count(*) FILTER (
            WHERE s.stripe_invoice_id IS NOT NULL AND l.stripe_invoice_id IS NULL
          )::int AS missing_local_records,
          count(*) FILTER (
            WHERE s.stripe_invoice_id IS NULL AND l.stripe_invoice_id IS NOT NULL
          )::int AS unmatched_local_records,
          count(*) FILTER (
            WHERE s.stripe_invoice_id IS NOT NULL AND l.stripe_invoice_id IS NOT NULL
              AND (
                s.stripe_subscription_id IS DISTINCT FROM l.stripe_subscription_id OR
                s.amount_paid_minor IS DISTINCT FROM l.amount_paid_minor OR
                s.currency IS DISTINCT FROM l.currency OR
                s.invoice_created_at IS DISTINCT FROM l.invoice_created_at OR
                s.paid_at IS DISTINCT FROM l.paid_at
              )
          )::int AS conflicts
        FROM source_rows s
        FULL OUTER JOIN local_rows l
          ON s.stripe_invoice_id = l.stripe_invoice_id
      `);
      const result = row as unknown as Record<string, unknown> | undefined;
      const number = (value: unknown) => Number(value ?? 0);
      return {
        localRecordsMatched: number(result?.local_records_matched),
        missingLocalRecords: number(result?.missing_local_records),
        unmatchedLocalRecords: number(result?.unmatched_local_records),
        conflicts: number(result?.conflicts),
      };
    },

    async completeRun({ run, comparison, sourceSnapshotAt, comparisonCompletedAt }) {
      await db.transaction(async (tx) => {
        const [lockedRun] = await tx.select().from(growthRevenueReconciliationRuns)
          .where(and(
            eq(growthRevenueReconciliationRuns.id, run.id),
            eq(growthRevenueReconciliationRuns.orgId, run.orgId),
          )).for("update").limit(1);
        if (!lockedRun || lockedRun.status === "completed" || lockedRun.status === "failed") {
          throw new Error("reconciliation_run_not_writable");
        }
        if (options.leaseTokenHash && lockedRun.workerLeaseTokenHash !== options.leaseTokenHash) {
          throw new Error("reconciliation_worker_lease_lost");
        }
        if (!lockedRun.paginationComplete || !lockedRun.sourceSnapshotAt ||
            asDate(lockedRun.sourceSnapshotAt).getTime() !== sourceSnapshotAt.getTime()) {
          throw new Error("reconciliation_source_not_complete");
        }
        await tx.update(growthRevenueReconciliationRuns).set({
          status: "completed",
          paginationComplete: true,
          localRecordsMatched: comparison.localRecordsMatched,
          missingLocalRecords: comparison.missingLocalRecords,
          unmatchedLocalRecords: comparison.unmatchedLocalRecords,
          conflicts: comparison.conflicts,
          comparisonCompletedAt,
          finishedAt: comparisonCompletedAt,
          updatedAt: comparisonCompletedAt,
        }).where(eq(growthRevenueReconciliationRuns.id, run.id));
      });
    },

    async recordFailure({ run, failureCode }) {
      await db.transaction(async (tx) => {
        const [lockedRun] = await tx.select().from(growthRevenueReconciliationRuns)
          .where(and(
            eq(growthRevenueReconciliationRuns.id, run.id),
            eq(growthRevenueReconciliationRuns.orgId, run.orgId),
          )).for("update").limit(1);
        if (!lockedRun || lockedRun.status === "completed" || lockedRun.status === "failed") return;
        if (options.leaseTokenHash && lockedRun.workerLeaseTokenHash !== options.leaseTokenHash) return;
        await tx.update(growthRevenueReconciliationRuns).set({
          status: "partial",
          failedPages: lockedRun.failedPages + 1,
          failureCode: /^[a-z0-9_:-]{1,80}$/.test(failureCode) ? failureCode : "worker_failure",
          updatedAt: new Date(),
        }).where(eq(growthRevenueReconciliationRuns.id, run.id));
      });
    },
  };
}
