import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@nexora/database";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Internal operational snapshot; organisation identifiers are deliberately excluded. */
export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(request.headers.get("authorization"), process.env.CRON_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: "database_not_configured" }, { status: 503 });
  }

  const [statusRows, aggregateRows, failureRows] = await Promise.all([
    db.execute(sql`
      SELECT stream, status, COUNT(*)::int AS run_count, MAX(updated_at) AS latest_updated_at
      FROM growth_revenue_reconciliation_runs
      GROUP BY stream, status
      ORDER BY stream ASC, status ASC
    `),
    db.execute(sql`
      SELECT
        COUNT(*) FILTER (WHERE status IN ('queued', 'running', 'partial'))::int AS active_runs,
        COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_runs,
        COUNT(*) FILTER (
          WHERE worker_lease_token_hash IS NOT NULL AND worker_lease_expires_at <= now()
            AND status IN ('queued', 'running', 'partial')
        )::int AS expired_leases,
        COUNT(*) FILTER (
          WHERE status IN ('queued', 'partial') AND updated_at < now() - interval '15 minutes'
        )::int AS stale_runs,
        COALESCE(
          EXTRACT(EPOCH FROM (now() - MIN(created_at) FILTER (WHERE status = 'queued')))::int,
          0
        ) AS oldest_queued_age_seconds
      FROM growth_revenue_reconciliation_runs
    `),
    db.execute(sql`
      SELECT id, stream, failure_code, worker_attempts, failed_pages, updated_at
      FROM growth_revenue_reconciliation_runs
      WHERE status = 'failed'
      ORDER BY updated_at DESC
      LIMIT 10
    `),
  ]);

  const aggregate = (aggregateRows as unknown as Array<{
    active_runs: number; failed_runs: number; expired_leases: number;
    stale_runs: number; oldest_queued_age_seconds: number;
  }>)[0] ?? {
    active_runs: 0, failed_runs: 0, expired_leases: 0, stale_runs: 0,
    oldest_queued_age_seconds: 0,
  };
  const degraded = Number(aggregate.failed_runs) > 0 ||
    Number(aggregate.expired_leases) > 0 || Number(aggregate.stale_runs) > 0;

  return NextResponse.json({
    status: degraded ? "degraded" : "healthy",
    generatedAt: new Date().toISOString(),
    summary: {
      activeRuns: Number(aggregate.active_runs),
      failedRuns: Number(aggregate.failed_runs),
      expiredLeases: Number(aggregate.expired_leases),
      staleRuns: Number(aggregate.stale_runs),
      oldestQueuedAgeSeconds: Number(aggregate.oldest_queued_age_seconds),
    },
    byStreamAndStatus: statusRows,
    recentFailures: failureRows,
  });
}
