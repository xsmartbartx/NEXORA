import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@nexora/database";
import type { StripeBackfillWindow } from "./stripe-backfill-core";
import type { ScanStripePaidInvoicePageResult } from "./stripe-invoice-scanner";
import { runStripeInvoiceReconciliationWorkerTick } from "./stripe-reconciliation-worker-core";
import { createStripeInvoiceWorkerDatabasePorts } from "./stripe-reconciliation-worker-database";

const MAX_WORKER_ATTEMPTS = 12;
const DEFAULT_LEASE_MS = 5 * 60 * 1000;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
function validOrgId(orgId: string): boolean {
  return /^org_[A-Za-z0-9]{1,120}$/.test(orgId);
}
export function validateStripeInvoiceWorkerRuntimeInput(input: {
  orgId: string;
  pageSize?: number;
  leaseDurationMs?: number;
}): { pageSize: number; leaseDurationMs: number } {
  if (!validOrgId(input.orgId)) throw new Error("invalid_worker_org");
  const pageSize = input.pageSize ?? 100;
  const leaseDurationMs = input.leaseDurationMs ?? DEFAULT_LEASE_MS;
  if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) {
    throw new Error("invalid_worker_page_size");
  }
  if (!Number.isSafeInteger(leaseDurationMs) || leaseDurationMs < 30_000 || leaseDurationMs > 900_000) {
    throw new Error("invalid_worker_lease_duration");
  }
  return { pageSize, leaseDurationMs };
}
export interface RunOneStripeInvoiceWorkerJobInput {
  /** Organisation comes from a trusted scheduler/internal queue, never a request body. */
  orgId: string;
  pageSize?: number;
  leaseDurationMs?: number;
  scanPage(input: {
    orgId: string;
    window: StripeBackfillWindow;
    startingAfter: string | null;
    pageSize: number;
  }): Promise<ScanStripePaidInvoicePageResult>;
}
export type RunOneStripeInvoiceWorkerJobResult =
  | { claimed: false }
  | {
      claimed: true;
      runId: string;
      result: Awaited<ReturnType<typeof runStripeInvoiceReconciliationWorkerTick>>;
    };

/** Lists tenants with eligible work; no tenant identifiers are accepted from the caller. */
export async function listRunnableStripeInvoiceWorkerOrganisations(
  limit = 25,
): Promise<string[]> {
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new Error("invalid_worker_organisation_limit");
  }
  const rows = await db.execute(sql`
    SELECT org_id
    FROM growth_revenue_reconciliation_runs
    WHERE stream = 'invoice_paid'
      AND status IN ('queued', 'partial', 'running')
      AND (worker_lease_expires_at IS NULL OR worker_lease_expires_at <= now())
    GROUP BY org_id
    ORDER BY MIN(updated_at) ASC
    LIMIT ${limit}
  `);
  return (rows as unknown as Array<{ org_id: string }>).map((row) => row.org_id);
}

/** Claims and processes at most one page for one organisation. */
export async function runOneStripeInvoiceWorkerJob(
  input: RunOneStripeInvoiceWorkerJobInput,
): Promise<RunOneStripeInvoiceWorkerJobResult> {
  const { pageSize, leaseDurationMs } = validateStripeInvoiceWorkerRuntimeInput(input);

  const tokenHash = hashToken(randomUUID());
  const leaseExpiresAt = new Date(Date.now() + leaseDurationMs);

  await db.execute(sql`
    UPDATE growth_revenue_reconciliation_runs
    SET status = 'failed',
        finished_at = now(),
        failure_code = 'worker_attempts_exhausted',
        worker_lease_token_hash = NULL,
        worker_lease_expires_at = NULL,
        updated_at = now()
    WHERE org_id = ${input.orgId}
      AND stream = 'invoice_paid'
      AND status IN ('queued', 'partial', 'running')
      AND worker_attempts >= ${MAX_WORKER_ATTEMPTS}
      AND (worker_lease_expires_at IS NULL OR worker_lease_expires_at <= now())
  `);

  const rows = await db.execute(sql`
    WITH candidate AS (
      SELECT id
      FROM growth_revenue_reconciliation_runs
      WHERE org_id = ${input.orgId}
        AND stream = 'invoice_paid'
        AND status IN ('queued', 'partial', 'running')
        AND worker_attempts < ${MAX_WORKER_ATTEMPTS}
        AND (worker_lease_expires_at IS NULL OR worker_lease_expires_at <= now())
      ORDER BY created_at ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    UPDATE growth_revenue_reconciliation_runs AS run
    SET status = 'running',
        worker_lease_token_hash = ${tokenHash},
        worker_lease_expires_at = ${leaseExpiresAt},
        worker_attempts = run.worker_attempts + 1,
        updated_at = now()
    FROM candidate
    WHERE run.id = candidate.id AND run.org_id = ${input.orgId}
    RETURNING run.id
  `);
  const claimed = rows[0] as { id?: string } | undefined;
  if (!claimed?.id) return { claimed: false };

  try {
    const ports = createStripeInvoiceWorkerDatabasePorts({
      scanPage: input.scanPage,
      leaseTokenHash: tokenHash,
    });
    const result = await runStripeInvoiceReconciliationWorkerTick({
      runId: claimed.id,
      orgId: input.orgId,
      pageSize,
      ports,
    });
    return { claimed: true, runId: claimed.id, result };
  } finally {
    await db.execute(sql`
      UPDATE growth_revenue_reconciliation_runs
      SET worker_lease_token_hash = NULL,
          worker_lease_expires_at = NULL,
          updated_at = now()
      WHERE id = ${claimed.id}
        AND org_id = ${input.orgId}
        AND status IN ('queued', 'partial', 'running')
        AND worker_lease_token_hash = ${tokenHash}
    `);
  }
}
