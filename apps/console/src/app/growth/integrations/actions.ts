"use server";

import { and, desc, eq } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import { db, growthAutomationOutbox, growthWorkflowRuns } from "@nexora/database";
import { logEventWithExecutor } from "@nexora/telemetry";
import { revalidatePath } from "next/cache";
import { growthWebhook, queueGrowthEvent } from "../../../lib/growth/events";
import { isEmailConfigured } from "../../../lib/growth/mailer";
import { isReportId as isUuid } from "../reports/report-export";

async function requireGrowthAdmin() {
  const { orgId, userId, orgRole } = await requireOrg();
  if (orgRole !== "org:admin") throw new Error("Only organisation admins can manage integrations.");
  return { orgId, userId };
}

export async function getGrowthIntegrations() {
  const { orgId, orgRole } = await requireOrg();
  const webhook = growthWebhook();
  // Undelivered events first: newer ones must not push them, and their "Send again", off the list.
  const [legacyEvents, automationEvents] = await Promise.all([
    db
      .select({
        id: growthWorkflowRuns.id,
        workflowKey: growthWorkflowRuns.workflowKey,
        status: growthWorkflowRuns.status,
        attemptCount: growthWorkflowRuns.attemptCount,
        errorCode: growthWorkflowRuns.errorCode,
        createdAt: growthWorkflowRuns.createdAt,
      })
      .from(growthWorkflowRuns)
      .where(eq(growthWorkflowRuns.orgId, orgId))
      .orderBy(
        desc(eq(growthWorkflowRuns.status, "dead_letter")),
        desc(growthWorkflowRuns.createdAt),
      )
      .limit(20),
    db
      .select({
        id: growthAutomationOutbox.id,
        event: growthAutomationOutbox.event,
        status: growthAutomationOutbox.status,
        attemptCount: growthAutomationOutbox.attemptCount,
        errorCode: growthAutomationOutbox.errorCode,
        createdAt: growthAutomationOutbox.createdAt,
      })
      .from(growthAutomationOutbox)
      .where(eq(growthAutomationOutbox.orgId, orgId))
      .orderBy(
        desc(eq(growthAutomationOutbox.status, "dead_letter")),
        desc(growthAutomationOutbox.createdAt),
      )
      .limit(20),
  ]);
  const events = [
    ...legacyEvents,
    ...automationEvents.map((event) => ({ ...event, workflowKey: `growth.${event.event}` })),
  ]
    .sort(
      (left, right) =>
        Number(right.status === "dead_letter") - Number(left.status === "dead_letter") ||
        right.createdAt.getTime() - left.createdAt.getTime(),
    )
    .slice(0, 20);
  return {
    canManage: orgRole === "org:admin",
    emailConnected: isEmailConfigured(),
    // Another organisation's webhook is none of this one's business.
    webhookHost: webhook?.orgId === orgId ? new URL(webhook.url).host : null,
    events,
  };
}

/** Queues an event with no customer data, to check the connection. */
export async function sendTestEvent(): Promise<void> {
  const { orgId, userId } = await requireGrowthAdmin();
  if (growthWebhook()?.orgId !== orgId) throw new Error("No automation is connected.");
  await queueGrowthEvent(db, { orgId, event: "test", actorId: userId, trigger: "manual" });
  revalidatePath("/growth/integrations");
}

/** Puts an event that ran out of attempts back in the queue. */
export async function retryGrowthEvent(formData: FormData): Promise<void> {
  const { orgId, userId } = await requireGrowthAdmin();
  const id = formData.get("eventId");
  if (typeof id !== "string" || !isUuid(id)) throw new Error("Unknown event");
  const now = new Date();
  await db.transaction(async (tx) => {
    const [legacyRun] = await tx
      .update(growthWorkflowRuns)
      .set({
        status: "queued",
        attemptCount: 0,
        availableAt: now,
        startedAt: null,
        finishedAt: null,
        errorCode: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(growthWorkflowRuns.id, id),
          eq(growthWorkflowRuns.orgId, orgId),
          eq(growthWorkflowRuns.status, "dead_letter"),
        ),
      )
      .returning({ id: growthWorkflowRuns.id });
    if (legacyRun) {
      await logEventWithExecutor(
        {
          orgId,
          actorId: userId,
          action: "console.growth.integration.event_retried",
          resourceType: "growth_workflow_run",
          resourceId: legacyRun.id,
        },
        tx,
      );
      return;
    }
    const [automationRun] = await tx
      .update(growthAutomationOutbox)
      .set({
        status: "queued",
        attemptCount: 0,
        availableAt: now,
        startedAt: null,
        finishedAt: null,
        errorCode: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(growthAutomationOutbox.id, id),
          eq(growthAutomationOutbox.orgId, orgId),
          eq(growthAutomationOutbox.status, "dead_letter"),
        ),
      )
      .returning({ id: growthAutomationOutbox.id });
    if (automationRun) {
      await logEventWithExecutor(
        {
          orgId,
          actorId: userId,
          action: "console.growth.integration.event_retried",
          resourceType: "growth_automation_outbox",
          resourceId: automationRun.id,
        },
        tx,
      );
    }
  });
  revalidatePath("/growth/integrations");
}
