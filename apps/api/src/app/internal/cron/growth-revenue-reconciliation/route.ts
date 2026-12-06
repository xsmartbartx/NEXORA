import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@nexora/database";
import {
  runOneStripeInvoiceWorkerJob,
  scanStripePaidInvoicePage,
} from "@nexora/billing";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ORGANISATIONS_PER_TICK = 25;

/**
 * Called by the hosting provider's cron scheduler.
 * The organisation list is derived from queued database work, never request input.
 */
export async function GET(request: Request) {
  if (!isAuthorizedCronRequest(
    request.headers.get("authorization"),
    process.env.CRON_SECRET,
  )) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  if (!process.env.DATABASE_URL || !process.env.STRIPE_SECRET_KEY) {
    return NextResponse.json({ error: "worker_not_configured" }, { status: 503 });
  }

  const candidates = await db.execute(sql`
    SELECT org_id
    FROM growth_revenue_reconciliation_runs
    WHERE stream = 'invoice_paid'
      AND status IN ('queued', 'partial', 'running')
      AND (worker_lease_expires_at IS NULL OR worker_lease_expires_at <= now())
    GROUP BY org_id
    ORDER BY MIN(updated_at) ASC
    LIMIT ${MAX_ORGANISATIONS_PER_TICK}
  `);

  let claimed = 0;
  let idle = 0;
  let errors = 0;

  for (const candidate of candidates as unknown as Array<{ org_id: string }>) {
    try {
      const result = await runOneStripeInvoiceWorkerJob({
        orgId: candidate.org_id,
        pageSize: 100,
        scanPage: ({ orgId, window, startingAfter, pageSize }) =>
          scanStripePaidInvoicePage({
            orgId,
            window,
            startingAfter,
            pageSize,
          }),
      });
      if (result.claimed) claimed += 1;
      else idle += 1;
    } catch {
      // Do not return or log tenant identifiers, provider payloads or credentials.
      errors += 1;
    }
  }

  return NextResponse.json({
    status: errors === 0 ? "ok" : "partial",
    organisationsConsidered: candidates.length,
    jobsClaimed: claimed,
    jobsSkipped: idle,
    errors,
    executedAt: new Date().toISOString(),
  });
}
