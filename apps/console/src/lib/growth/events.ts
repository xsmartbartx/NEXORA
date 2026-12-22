import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, lt, lte, sql } from "drizzle-orm";
import {
  db,
  growthApprovals,
  growthCampaigns,
  growthContentItems,
  growthContentVersions,
  growthLeads,
  growthReportSnapshots,
  growthWorkflowRuns,
} from "@nexora/database";
import type { RunSummary } from "./worker";

/**
 * Growth events for one automation webhook (n8n), which passes them on to
 * whatever CRM the operator uses. One organisation, configured by env only: the
 * token never enters Postgres (ADR-0014). Every event is a `growth_workflow_runs`
 * row, written in the transaction of the change it reports. The row holds no
 * contact details; the body is read from the lead or report when sending.
 */
export const GROWTH_EVENTS = [
  "lead.created",
  "lead.updated",
  "lead.deleted",
  "campaign.created",
  "campaign.updated",
  "campaign.status_changed",
  "content.approval_requested",
  "content.approved",
  "report.created",
  "test",
] as const;
export type GrowthEvent = (typeof GROWTH_EVENTS)[number];

const KEY_PREFIX = "growth.";
const RESOURCE_TYPES: Record<GrowthEvent, string | null> = {
  "lead.created": "growth_lead",
  "lead.updated": "growth_lead",
  "lead.deleted": "growth_lead",
  "campaign.created": "growth_campaign",
  "campaign.updated": "growth_campaign",
  "campaign.status_changed": "growth_campaign",
  "content.approval_requested": "growth_approval",
  "content.approved": "growth_approval",
  "report.created": "growth_report_snapshot",
  test: null,
};
const BATCH = 100;

export interface GrowthWebhook {
  url: string;
  token: string;
  orgId: string;
}

/** Plain HTTP carries lead details and the token in the clear, so it is only for this host or its Docker network. */
function isAllowedUrl(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { protocol, hostname, username, password } = new URL(value);
  if (username || password) return false;
  return (
    protocol === "https:" ||
    (protocol === "http:" && (!hostname.includes(".") || hostname === "127.0.0.1"))
  );
}

/** The webhook, or null when it is not (or wrongly) configured. */
export function growthWebhook(): GrowthWebhook | null {
  const url = process.env.GROWTH_WEBHOOK_URL;
  const token = process.env.GROWTH_WEBHOOK_TOKEN;
  const orgId = process.env.GROWTH_WEBHOOK_ORG_ID;
  if (!url || !token || !orgId || !isAllowedUrl(url)) return null;
  return { url, token, orgId };
}

/** Records an event to send. Does nothing for an organisation without a webhook. */
export async function queueGrowthEvent(
  executor: Pick<typeof db, "insert">,
  input: {
    orgId: string;
    event: GrowthEvent;
    resourceId?: string;
    actorId: string;
    trigger: "manual" | "schedule" | "approval";
  },
): Promise<void> {
  if (growthWebhook()?.orgId !== input.orgId) return;
  await executor.insert(growthWorkflowRuns).values({
    orgId: input.orgId,
    workflowKey: `${KEY_PREFIX}${input.event}`,
    triggerType: input.trigger,
    idempotencyKey: randomUUID(),
    resourceType: RESOURCE_TYPES[input.event],
    resourceId: input.resourceId ?? null,
    createdBy: input.actorId,
  });
}

/** The current state of what the event is about, or null when it no longer exists. */
async function eventData(orgId: string, event: string, resourceId: string | null) {
  if (event === "test") return { message: "Test event from NEXORA Console" };
  if (!resourceId) return null;
  // Everything else about the lead is gone, so the receiver finds its copy by this id.
  if (event === "lead.deleted") return { id: resourceId };
  if (
    event === "campaign.created" ||
    event === "campaign.updated" ||
    event === "campaign.status_changed"
  ) {
    const [campaign] = await db
      .select({
        id: growthCampaigns.id,
        name: growthCampaigns.name,
        objective: growthCampaigns.objective,
        status: growthCampaigns.status,
        startsAt: growthCampaigns.startsAt,
        endsAt: growthCampaigns.endsAt,
        budgetCents: growthCampaigns.budgetCents,
        currency: growthCampaigns.currency,
        utmCampaign: growthCampaigns.utmCampaign,
        landingUrl: growthCampaigns.landingUrl,
        createdAt: growthCampaigns.createdAt,
        updatedAt: growthCampaigns.updatedAt,
      })
      .from(growthCampaigns)
      .where(and(eq(growthCampaigns.id, resourceId), eq(growthCampaigns.orgId, orgId)));
    return campaign ?? null;
  }
  if (event === "content.approval_requested" || event === "content.approved") {
    const expectedApprovalStatus = event === "content.approval_requested" ? "pending" : "approved";
    const expectedItemStatus = event === "content.approval_requested" ? "in_review" : "approved";
    const [approval] = await db
      .select({
        approvalId: growthApprovals.id,
        contentVersionId: growthApprovals.contentVersionId,
        contentItemId: growthContentItems.id,
        title: growthContentItems.title,
        contentType: growthContentItems.contentType,
        channel: growthContentItems.channel,
        productSlug: growthContentItems.productSlug,
        campaignId: growthContentItems.campaignId,
        version: growthContentVersions.version,
        requestedAt: growthApprovals.requestedAt,
        requestedBy: growthApprovals.requestedBy,
        approvedAt: growthApprovals.reviewedAt,
        approvedBy: growthApprovals.reviewedBy,
      })
      .from(growthApprovals)
      .innerJoin(
        growthContentVersions,
        and(
          eq(growthContentVersions.id, growthApprovals.contentVersionId),
          eq(growthContentVersions.orgId, orgId),
        ),
      )
      .innerJoin(
        growthContentItems,
        and(
          eq(growthContentItems.id, growthContentVersions.contentItemId),
          eq(growthContentItems.orgId, orgId),
        ),
      )
      .where(
        and(
          eq(growthApprovals.id, resourceId),
          eq(growthApprovals.orgId, orgId),
          eq(growthApprovals.status, expectedApprovalStatus),
          eq(growthContentItems.status, expectedItemStatus),
          sql`${growthContentVersions.version} = (
            select max(v.version)
            from growth_content_versions v
            where v.content_item_id = ${growthContentItems.id}
              and v.org_id = ${orgId}
          )`,
        ),
      );
    // Deliberately omit the draft body. This event can notify a workflow, but is
    // not a publish command or permission to perform an external side effect.
    return approval ?? null;
  }
  if (event === "report.created") {
    const [report] = await db
      .select({
        id: growthReportSnapshots.id,
        title: growthReportSnapshots.title,
        reportType: growthReportSnapshots.reportType,
        periodStart: growthReportSnapshots.periodStart,
        periodEnd: growthReportSnapshots.periodEnd,
        snapshot: growthReportSnapshots.snapshot,
      })
      .from(growthReportSnapshots)
      .where(and(eq(growthReportSnapshots.id, resourceId), eq(growthReportSnapshots.orgId, orgId)));
    return report ?? null;
  }
  const [lead] = await db
    .select({
      id: growthLeads.id,
      email: growthLeads.email,
      name: growthLeads.name,
      company: growthLeads.company,
      stage: growthLeads.stage,
      source: growthLeads.source,
      medium: growthLeads.medium,
      utmSource: growthLeads.utmSource,
      utmMedium: growthLeads.utmMedium,
      utmCampaign: growthLeads.utmCampaign,
      utmContent: growthLeads.utmContent,
      utmTerm: growthLeads.utmTerm,
      consentStatus: growthLeads.consentStatus,
      consentSource: growthLeads.consentSource,
      createdAt: growthLeads.createdAt,
      updatedAt: growthLeads.updatedAt,
    })
    .from(growthLeads)
    .where(and(eq(growthLeads.id, resourceId), eq(growthLeads.orgId, orgId)));
  return lead ?? null;
}

/**
 * Sends the queued events. A receiver may see one twice (it answered, but the
 * answer was lost), so each carries an id that stays the same across attempts.
 */
export async function sendDueEvents(
  now: Date = new Date(),
  fetchImpl: typeof fetch = fetch,
): Promise<RunSummary> {
  const summary: RunSummary = { done: 0, failed: 0 };
  const webhook = growthWebhook();
  if (!webhook) return summary;

  // "running" with its time come is a run whose process died before the answer.
  const due = and(
    eq(growthWorkflowRuns.orgId, webhook.orgId),
    inArray(growthWorkflowRuns.status, ["queued", "running", "failed"]),
    lte(growthWorkflowRuns.availableAt, now),
    lt(growthWorkflowRuns.attemptCount, growthWorkflowRuns.maxAttempts),
  );
  const queued = await db
    .select({ id: growthWorkflowRuns.id })
    .from(growthWorkflowRuns)
    .where(due)
    .orderBy(asc(growthWorkflowRuns.createdAt))
    .limit(BATCH);

  for (const { id } of queued) {
    const [run] = await db
      .update(growthWorkflowRuns)
      .set({
        status: "running",
        attemptCount: sql`${growthWorkflowRuns.attemptCount} + 1`,
        availableAt: sql`${now.toISOString()}::timestamptz + interval '10 minutes' * power(2, ${growthWorkflowRuns.attemptCount})`,
        startedAt: now,
        updatedAt: now,
      })
      .where(and(eq(growthWorkflowRuns.id, id), due))
      .returning();
    if (!run) continue; // Another process took it.

    const finish = (status: string, errorCode: string | null) =>
      db
        .update(growthWorkflowRuns)
        .set({
          status,
          errorCode,
          updatedAt: new Date(),
          finishedAt: status === "failed" ? null : new Date(),
        })
        .where(eq(growthWorkflowRuns.id, run.id));

    const event = run.workflowKey.slice(KEY_PREFIX.length);
    let errorCode: string;
    try {
      const data = await eventData(run.orgId, event, run.resourceId);
      if (!data) {
        await finish("cancelled", "resource_not_eligible");
        continue;
      }
      const response = await fetchImpl(webhook.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${webhook.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          id: run.id,
          event,
          occurredAt: run.createdAt,
          organizationId: run.orgId,
          data,
        }),
        redirect: "error",
        signal: AbortSignal.timeout(15_000),
      });
      if (response.ok) {
        await finish("succeeded", null);
        summary.done += 1;
        continue;
      }
      errorCode = `http_${response.status}`;
    } catch {
      errorCode = "network";
    }
    summary.failed += 1;
    await finish(run.attemptCount >= run.maxAttempts ? "dead_letter" : "failed", errorCode);
  }
  return summary;
}
