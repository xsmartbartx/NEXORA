import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, lt, lte, sql } from "drizzle-orm";
import {
  db,
  growthApprovals,
  growthAutomationOutbox,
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
  "report.created",
  "test",
] as const;
export type GrowthEvent = (typeof GROWTH_EVENTS)[number];

const KEY_PREFIX = "growth.";
const RESOURCE_TYPES: Record<GrowthEvent, string | null> = {
  "lead.created": "growth_lead",
  "lead.updated": "growth_lead",
  "lead.deleted": "growth_lead",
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
    trigger: "manual" | "schedule";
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
 * The time as a run goes on, counted from the `now` it was given. A batch of slow
 * posts can take many minutes, and each claim's retry delay starts at that claim.
 */
function runClock(now: Date): () => Date {
  const start = performance.now();
  return () => new Date(now.getTime() + (performance.now() - start));
}

/** Posts one event. Null when the receiver took it, otherwise the error code to keep. */
async function postEvent(
  webhook: GrowthWebhook,
  run: { id: string; orgId: string; createdAt: Date },
  event: string,
  data: unknown,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  try {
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
    return response.ok ? null : `http_${response.status}`;
  } catch {
    return "network";
  }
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

  const clock = runClock(now);
  // "running" with its time come is a run whose process died before the answer.
  const dueAt = (time: Date) =>
    and(
      eq(growthWorkflowRuns.orgId, webhook.orgId),
      inArray(growthWorkflowRuns.status, ["queued", "running", "failed"]),
      lte(growthWorkflowRuns.availableAt, time),
      lt(growthWorkflowRuns.attemptCount, growthWorkflowRuns.maxAttempts),
    );
  const queued = await db
    .select({ id: growthWorkflowRuns.id })
    .from(growthWorkflowRuns)
    .where(dueAt(now))
    .orderBy(asc(growthWorkflowRuns.createdAt))
    .limit(BATCH);

  for (const { id } of queued) {
    const claimedAt = clock();
    const [run] = await db
      .update(growthWorkflowRuns)
      .set({
        status: "running",
        attemptCount: sql`${growthWorkflowRuns.attemptCount} + 1`,
        availableAt: sql`${claimedAt.toISOString()}::timestamptz + interval '10 minutes' * power(2, ${growthWorkflowRuns.attemptCount})`,
        startedAt: claimedAt,
        updatedAt: claimedAt,
      })
      .where(and(eq(growthWorkflowRuns.id, id), dueAt(claimedAt)))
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
    let errorCode: string | null;
    try {
      const data = await eventData(run.orgId, event, run.resourceId);
      if (!data) {
        await finish("cancelled", "resource_deleted");
        continue;
      }
      errorCode = await postEvent(webhook, run, event, data, fetchImpl);
      if (errorCode === null) {
        await finish("succeeded", null);
        summary.done += 1;
        continue;
      }
    } catch {
      errorCode = "network";
    }
    summary.failed += 1;
    await finish(run.attemptCount >= run.maxAttempts ? "dead_letter" : "failed", errorCode);
  }
  return summary;
}

/**
 * Events for campaigns and human content approvals use a separate outbox table.
 * Legacy workers only poll growth_workflow_runs, so rolling deploys and rollbacks
 * cannot claim and discard event types they do not understand.
 */
export const GROWTH_AUTOMATION_EVENTS = [
  "campaign.created",
  "campaign.updated",
  "campaign.status_changed",
  "content.approval_requested",
  "content.approved",
] as const;
export type GrowthAutomationEvent = (typeof GROWTH_AUTOMATION_EVENTS)[number];

export async function queueGrowthAutomationEvent(
  executor: Pick<typeof db, "insert">,
  input: {
    orgId: string;
    event: GrowthAutomationEvent;
    resourceId: string;
    actorId: string;
    trigger: "manual" | "approval";
  },
): Promise<void> {
  if (growthWebhook()?.orgId !== input.orgId) return;
  await executor.insert(growthAutomationOutbox).values({
    orgId: input.orgId,
    event: input.event,
    resourceType: input.event.startsWith("campaign.") ? "growth_campaign" : "growth_approval",
    resourceId: input.resourceId,
    actorId: input.actorId,
    triggerType: input.trigger,
    idempotencyKey: randomUUID(),
  });
}

class UnsupportedGrowthAutomationEvent extends Error {}

async function automationEventData(
  orgId: string,
  event: GrowthAutomationEvent,
  resourceId: string,
) {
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
        createdAt: growthCampaigns.createdAt,
        updatedAt: growthCampaigns.updatedAt,
      })
      .from(growthCampaigns)
      .where(and(eq(growthCampaigns.id, resourceId), eq(growthCampaigns.orgId, orgId)));
    return campaign ?? null;
  }

  if (event === "content.approval_requested" || event === "content.approved") {
    const isApprovalRequest = event === "content.approval_requested";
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
        approvalStatus: growthApprovals.status,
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
          isApprovalRequest
            ? inArray(growthApprovals.status, ["pending", "approved", "rejected"])
            : eq(growthApprovals.status, "approved"),
          ...(isApprovalRequest ? [] : [eq(growthContentItems.status, "approved")]),
          sql`${growthApprovals.id} = (
            select a.id
            from growth_approvals a
            where a.content_version_id = ${growthApprovals.contentVersionId}
              and a.org_id = ${orgId}
            order by a.requested_at desc, a.id desc
            limit 1
          )`,
          sql`${growthContentVersions.version} = (
            select max(v.version)
            from growth_content_versions v
            where v.content_item_id = ${growthContentItems.id}
              and v.org_id = ${orgId}
          )`,
        ),
      );
    // No draft body is sent. This is a notification, never publishing authority.
    return approval ?? null;
  }

  throw new UnsupportedGrowthAutomationEvent(event);
}

/**
 * Sends version-isolated campaign and approval notifications. Expired final
 * attempts are reaped into dead letters so a process crash cannot strand them
 * forever in "running".
 */
export async function sendDueGrowthAutomationEvents(
  now: Date = new Date(),
  fetchImpl: typeof fetch = fetch,
): Promise<RunSummary> {
  const summary: RunSummary = { done: 0, failed: 0 };
  const webhook = growthWebhook();
  if (!webhook) return summary;

  await db
    .update(growthAutomationOutbox)
    .set({
      status: "dead_letter",
      errorCode: "worker_lost_after_final_attempt",
      finishedAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(growthAutomationOutbox.orgId, webhook.orgId),
        eq(growthAutomationOutbox.status, "running"),
        sql`${growthAutomationOutbox.attemptCount} >= ${growthAutomationOutbox.maxAttempts}`,
        lte(growthAutomationOutbox.availableAt, now),
      ),
    );

  const clock = runClock(now);
  const dueAt = (time: Date) =>
    and(
      eq(growthAutomationOutbox.orgId, webhook.orgId),
      inArray(growthAutomationOutbox.status, ["queued", "running", "failed"]),
      lte(growthAutomationOutbox.availableAt, time),
      lt(growthAutomationOutbox.attemptCount, growthAutomationOutbox.maxAttempts),
    );
  const queued = await db
    .select({ id: growthAutomationOutbox.id })
    .from(growthAutomationOutbox)
    .where(dueAt(now))
    .orderBy(asc(growthAutomationOutbox.createdAt))
    .limit(BATCH);

  for (const { id } of queued) {
    const claimedAt = clock();
    const [run] = await db
      .update(growthAutomationOutbox)
      .set({
        status: "running",
        attemptCount: sql`${growthAutomationOutbox.attemptCount} + 1`,
        availableAt: sql`${claimedAt.toISOString()}::timestamptz + interval '10 minutes' * power(2, ${growthAutomationOutbox.attemptCount})`,
        startedAt: claimedAt,
        updatedAt: claimedAt,
      })
      .where(and(eq(growthAutomationOutbox.id, id), dueAt(claimedAt)))
      .returning();
    if (!run) continue;

    // Only while this attempt still holds the row: a late result must not overwrite a newer one.
    const finish = (
      status: "succeeded" | "failed" | "cancelled" | "dead_letter",
      errorCode: string | null,
    ) =>
      db
        .update(growthAutomationOutbox)
        .set({
          status,
          errorCode,
          updatedAt: new Date(),
          finishedAt: status === "failed" ? null : new Date(),
        })
        .where(
          and(
            eq(growthAutomationOutbox.id, run.id),
            eq(growthAutomationOutbox.status, "running"),
            eq(growthAutomationOutbox.attemptCount, run.attemptCount),
          ),
        );

    let errorCode: string | null;
    try {
      const data = await automationEventData(
        run.orgId,
        run.event as GrowthAutomationEvent,
        run.resourceId,
      );
      if (!data) {
        await finish("cancelled", "resource_not_eligible");
        continue;
      }
      errorCode = await postEvent(webhook, run, run.event, data, fetchImpl);
      if (errorCode === null) {
        await finish("succeeded", null);
        summary.done += 1;
        continue;
      }
    } catch (error) {
      errorCode =
        error instanceof UnsupportedGrowthAutomationEvent ? "unsupported_event" : "network";
    }
    summary.failed += 1;
    await finish(run.attemptCount >= run.maxAttempts ? "dead_letter" : "failed", errorCode);
  }
  return summary;
}
