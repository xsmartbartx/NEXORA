import Stripe from "stripe";
import { and, eq, isNull, sql } from "drizzle-orm";
import {
  apiKeys,
  auditEvents,
  db,
  growthApprovals,
  growthAutomationOutbox,
  growthCampaigns,
  growthContentItems,
  growthContentVersions,
  growthCustomerPersonas,
  growthCustomerSegments,
  growthExperiments,
  growthIntegrations,
  growthLeads,
  growthLeadTouchpoints,
  growthProductProfiles,
  growthReportDeliveries,
  growthReportSchedules,
  growthReportSnapshots,
  growthReportSubscribers,
  growthSegmentProductFits,
  growthSettings,
  growthStrategyRecommendations,
  growthWorkflowRuns,
  productSuspensions,
  subscriptions,
} from "@nexora/database";
import { getStripeClient, isStripeConfigured } from "./stripe-client";

const ENDED_STATUSES = new Set(["canceled", "incomplete_expired"]);

/**
 * Every table with an organisation's rows, in an order its foreign keys allow
 * (a workflow run blocks deleting the approval it used). A new table with an
 * `org_id` column belongs here; account-deletion.test.ts fails until it is.
 */
export const ORGANIZATION_TABLES = [
  apiKeys,
  productSuspensions,
  auditEvents,
  subscriptions,
  growthWorkflowRuns,
  growthIntegrations,
  growthReportDeliveries,
  growthReportSnapshots,
  growthReportSchedules,
  growthReportSubscribers,
  growthSettings,
  growthApprovals,
  growthContentVersions,
  growthContentItems,
  growthLeadTouchpoints,
  growthLeads,
  growthCampaigns,
  growthExperiments,
  growthStrategyRecommendations,
  growthSegmentProductFits,
  growthCustomerPersonas,
  growthCustomerSegments,
  growthProductProfiles,
  // Last, though it has no foreign keys: a campaign or approval change that is still running holds its
  // row, so the deletes above wait for it, and this one then also removes the event it queued.
  growthAutomationOutbox,
] as const;

/**
 * Deletes everything NEXORA stores for an organisation (privacy policy §4:
 * "deleted within 30 days" of closure). Idempotent — safe to run again on a
 * retried webhook. Invoices stay in Stripe, which keeps them under its own
 * terms, so tax-retention obligations don't depend on our rows.
 *
 * Every one of the organisation's Stripe subscriptions is cancelled first
 * (Sentinel, CSPM and Gateway bill independently — packages/billing/src/plans.ts —
 * so an org can have more than one): deleting our rows without that would
 * leave a closed organisation being billed with nothing to show for it.
 */
export async function purgeOrganizationData(orgId: string): Promise<void> {
  const orgSubscriptions = await db
    .select({
      stripeSubscriptionId: subscriptions.stripeSubscriptionId,
      status: subscriptions.status,
    })
    .from(subscriptions)
    .where(eq(subscriptions.orgId, orgId));

  const active = orgSubscriptions.filter((s) => !ENDED_STATUSES.has(s.status));
  if (active.length > 0) {
    if (!isStripeConfigured()) {
      throw new Error(
        "Cannot cancel the organisation's Stripe subscription(s): Stripe is not configured.",
      );
    }
    for (const subscription of active) {
      try {
        await getStripeClient().subscriptions.cancel(subscription.stripeSubscriptionId);
      } catch (err) {
        const alreadyGone =
          err instanceof Stripe.errors.StripeInvalidRequestError && err.code === "resource_missing";
        if (!alreadyGone) throw err;
      }
    }
  }

  await db.transaction(async (tx) => {
    // Growth report snapshots refuse deletion unless the transaction announces it (migration 0020).
    await tx.execute(sql`set local nexora.growth_report_purge = 'on'`);
    for (const table of ORGANIZATION_TABLES) {
      await tx.delete(table).where(eq(table.orgId, orgId));
    }
  });
}

/** Deletes a user's own audit events that aren't part of any organisation's record, and their report emails. */
export async function purgeUserData(userId: string): Promise<void> {
  await db.delete(growthReportSubscribers).where(eq(growthReportSubscribers.userId, userId));
  await db.delete(growthReportDeliveries).where(eq(growthReportDeliveries.userId, userId));
  await db
    .delete(auditEvents)
    .where(and(eq(auditEvents.actorId, userId), isNull(auditEvents.orgId)));
}
