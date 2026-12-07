import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@nexora/database";
import {
  createReconciliationRecoveryScheduleKey,
  MAX_MANUAL_RECONCILIATION_RECOVERIES,
  validateReconciliationRecoveryRequest,
} from "@nexora/billing";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

interface FailedRun {
  id: string;
  org_id: string;
  stream: "invoice_paid" | "revenue_adjustment";
  status: string;
  failure_code: string | null;
  worker_attempts: number;
  window_start: Date;
  window_end: Date;
}

interface RecoveryResult { runId: string; created: boolean; }

export async function POST(request: Request) {
  if (!isAuthorizedCronRequest(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "database_not_configured" }, { status: 503 });
  }
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (contentLength > 2048) {
    return NextResponse.json({ error: "request_too_large" }, { status: 413 });
  }

  let recoveryRequest: ReturnType<typeof validateReconciliationRecoveryRequest>;
  try {
    recoveryRequest = validateReconciliationRecoveryRequest(await request.json());
  } catch {
    return NextResponse.json({ error: "invalid_request" }, { status: 400 });
  }
  const scheduleKey = createReconciliationRecoveryScheduleKey(recoveryRequest);

  try {
    const result = await db.transaction(async (tx): Promise<RecoveryResult> => {
      const sourceRows = await tx.execute(sql`
        SELECT id, org_id, stream, status, failure_code, worker_attempts, window_start, window_end
        FROM growth_revenue_reconciliation_runs
        WHERE id = ${recoveryRequest.runId}
        FOR UPDATE
      `);
      const source = (sourceRows as unknown as FailedRun[])[0];
      if (!source) throw new Error("reconciliation_run_not_found");
      if (source.status !== "failed" || source.failure_code !== "worker_attempts_exhausted") {
        throw new Error("reconciliation_run_not_recoverable");
      }

      await tx.execute(sql`
        SELECT pg_advisory_xact_lock(hashtextextended(${source.org_id + ":" + source.stream}, 0))
      `);

      const priorRequest = await tx.execute(sql`
        SELECT id FROM growth_revenue_reconciliation_runs
        WHERE org_id = ${source.org_id} AND stream = ${source.stream}
          AND schedule_key = ${scheduleKey}
        LIMIT 1
      `);
      const existing = (priorRequest as unknown as Array<{ id: string }>)[0];
      if (existing) return { runId: existing.id, created: false };

      const recoveryRows = await tx.execute(sql`
        SELECT COUNT(*)::int AS recovery_count
        FROM growth_revenue_reconciliation_runs
        WHERE org_id = ${source.org_id} AND stream = ${source.stream}
          AND recovery_of_run_id = ${source.id}
      `);
      const recoveryCount = Number(
        (recoveryRows as unknown as Array<{ recovery_count: number }>)[0]?.recovery_count ?? 0,
      );
      if (recoveryCount >= MAX_MANUAL_RECONCILIATION_RECOVERIES) {
        throw new Error("reconciliation_recovery_limit_reached");
      }

      const activeRows = await tx.execute(sql`
        SELECT id FROM growth_revenue_reconciliation_runs
        WHERE org_id = ${source.org_id} AND stream = ${source.stream}
          AND status IN ('queued', 'running', 'partial')
          AND window_start < ${source.window_end} AND window_end > ${source.window_start}
        LIMIT 1
      `);
      if ((activeRows as unknown as Array<{ id: string }>).length > 0) {
        throw new Error("overlapping_reconciliation_run_active");
      }

      const insertedRows = await tx.execute(sql`
        INSERT INTO growth_revenue_reconciliation_runs
          (org_id, source, stream, schedule_key, recovery_of_run_id, window_start, window_end,
           status, created_at, updated_at)
        VALUES (${source.org_id}, 'stripe', ${source.stream}, ${scheduleKey}, ${source.id},
                ${source.window_start}, ${source.window_end}, 'queued', now(), now())
        RETURNING id
      `);
      const runId = (insertedRows as unknown as Array<{ id: string }>)[0]?.id;
      if (!runId) throw new Error("reconciliation_recovery_insert_failed");

      await tx.execute(sql`
        INSERT INTO growth_revenue_reconciliation_checkpoints
          (org_id, run_id, stream, cursor_after, pages_scanned, records_scanned, pagination_complete, updated_at)
        VALUES (${source.org_id}, ${runId}, ${source.stream}, NULL, 0, 0, false, now())
      `);
      await tx.execute(sql`
        INSERT INTO audit_events
          (org_id, actor_id, action, resource_type, resource_id, outcome, metadata, created_at)
        VALUES (
          ${source.org_id}, 'system:reconciliation-ops',
          'growth_revenue_reconciliation.recovery_created',
          'growth_revenue_reconciliation_run', ${runId}, 'success',
          ${JSON.stringify({ sourceRunId: source.id, stream: source.stream, requestId: recoveryRequest.requestId })}::jsonb,
          now()
        )
      `);
      return { runId, created: true };
    });

    return NextResponse.json({
      status: result.created ? "created" : "already_created",
      runId: result.runId,
      created: result.created,
    }, { status: result.created ? 201 : 200 });
  } catch (error) {
    const code = error instanceof Error ? error.message : "reconciliation_recovery_failed";
    const status =
      code === "reconciliation_run_not_found" ? 404 :
      code === "reconciliation_run_not_recoverable" ||
      code === "reconciliation_recovery_limit_reached" ||
      code === "overlapping_reconciliation_run_active" ? 409 : 500;
    return NextResponse.json({ error: status === 500 ? "reconciliation_recovery_failed" : code }, { status });
  }
}
