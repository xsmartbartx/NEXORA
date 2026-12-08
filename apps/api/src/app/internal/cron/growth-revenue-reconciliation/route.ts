import { NextResponse } from "next/server";
import {
  listRunnableStripeInvoiceWorkerOrganisations,
  runOneStripeInvoiceWorkerJob,
  scanStripePaidInvoicePage,
  listRunnableStripeAdjustmentWorkerOrganisations,
  runOneStripeAdjustmentWorkerJob,
  scanStripeRevenueAdjustmentPage,
  isStripeConfigured,
  scheduleStripeRevenueReconciliationRuns,
} from "@nexora/billing";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_JOBS_PER_TICK = 5;

/**
 * Called by the hosting provider's cron scheduler.
 * POST is intentional: this endpoint plans work, claims worker leases and advances run state.
 * Tenant lists are derived from persisted subscription mappings and queued database work,
 * never request input.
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

  const scheduling = await scheduleStripeRevenueReconciliationRuns({
    lookbackMonths: 12,
    maxRuns: MAX_JOBS_PER_TICK,
    organisationLimit: 100,
  });

  const [invoiceOrganisations, adjustmentOrganisations] = await Promise.all([
    listRunnableStripeInvoiceWorkerOrganisations(MAX_JOBS_PER_TICK),
    listRunnableStripeAdjustmentWorkerOrganisations(MAX_JOBS_PER_TICK),
  ]);

  const jobs: Array<{ stream: "invoice_paid" | "revenue_adjustment"; orgId: string }> = [];
  for (let index = 0; index < MAX_JOBS_PER_TICK; index += 1) {
    if (invoiceOrganisations[index]) jobs.push({ stream: "invoice_paid", orgId: invoiceOrganisations[index] });
    if (adjustmentOrganisations[index]) jobs.push({ stream: "revenue_adjustment", orgId: adjustmentOrganisations[index] });
  }
  const boundedJobs = jobs.slice(0, MAX_JOBS_PER_TICK);

  let invoiceClaimed = 0;
  let adjustmentClaimed = 0;
  let skipped = 0;
  let errors = 0;

  for (const job of boundedJobs) {
    try {
      if (job.stream === "invoice_paid") {
        const result = await runOneStripeInvoiceWorkerJob({
          orgId: job.orgId,
          pageSize: 100,
          scanPage: ({ orgId, window, startingAfter, pageSize }) =>
            scanStripePaidInvoicePage({ orgId, window, startingAfter, pageSize }),
        });
        if (result.claimed) invoiceClaimed += 1;
        else skipped += 1;
      } else {
        const result = await runOneStripeAdjustmentWorkerJob({
          orgId: job.orgId,
          pageSize: 100,
          scanPage: ({ orgId, window, startingAfter, pageSize }) =>
            scanStripeRevenueAdjustmentPage({ orgId, window, startingAfter, pageSize }),
        });
        if (result.claimed) adjustmentClaimed += 1;
        else skipped += 1;
      }
    } catch {
      // Do not return or log tenant identifiers, provider payloads or credentials.
      errors += 1;
    }
  }

  return NextResponse.json({
    status: errors === 0 ? "ok" : "partial",
    runsScheduled: scheduling.runsCreated,
    scheduling: {
      organisationsConsidered: scheduling.organisationsConsidered,
      existingWindows: scheduling.existingWindows,
      overlappingWindows: scheduling.overlappingWindows,
      invalidOrganisationIds: scheduling.invalidOrganisationIds,
    },
    jobsConsidered: boundedJobs.length,
    invoiceJobsClaimed: invoiceClaimed,
    adjustmentJobsClaimed: adjustmentClaimed,
    jobsSkipped: skipped,
    errors,
    executedAt: new Date().toISOString(),
  });
}
