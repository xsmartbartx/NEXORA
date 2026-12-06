import { NextResponse } from "next/server";
import {
  listRunnableStripeInvoiceWorkerOrganisations,
  runOneStripeInvoiceWorkerJob,
  scanStripePaidInvoicePage,
  isStripeConfigured,
} from "@nexora/billing";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_ORGANISATIONS_PER_TICK = 5;

/**
 * Called by the hosting provider's cron scheduler.
 * POST is intentional: this endpoint claims leases and advances worker state.
 * The organisation list is derived from queued database work, never request input.
 */
export async function POST(request: Request) {
  if (!isAuthorizedCronRequest(
    request.headers.get("authorization"),
    process.env.CRON_SECRET,
  )) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  if (!process.env.DATABASE_URL || !isStripeConfigured()) {
    return NextResponse.json({ error: "worker_not_configured" }, { status: 503 });
  }

  const organisations = await listRunnableStripeInvoiceWorkerOrganisations(MAX_ORGANISATIONS_PER_TICK);

  let claimed = 0;
  let idle = 0;
  let errors = 0;

  for (const orgId of organisations) {
    try {
      const result = await runOneStripeInvoiceWorkerJob({
        orgId,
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
    organisationsConsidered: organisations.length,
    jobsClaimed: claimed,
    jobsSkipped: idle,
    errors,
    executedAt: new Date().toISOString(),
  });
}
