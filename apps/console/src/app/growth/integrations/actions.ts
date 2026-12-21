"use server";

import { and, desc, eq } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import { db, growthWorkflowRuns } from "@nexora/database";
import { logEvent } from "@nexora/telemetry";
import { revalidatePath } from "next/cache";
import { growthWebhook, queueGrowthEvent } from "@/lib/growth/events";
import { isEmailConfigured } from "@/lib/growth/mailer";
import { isReportId as isUuid } from "../reports/report-export";

async function requireGrowthAdmin() {
  const { orgId, userId, orgRole } = await requireOrg();
  if (orgRole !== "org:admin") throw new Error("Only organisation admins can manage integrations.");
  return { orgId, userId };
}

export async function getGrowthIntegrations() {
  const { orgId, orgRole } = await requireOrg();
  const webhook = growthWebhook();
  const events = await db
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
    .orderBy(desc(growthWorkflowRuns.createdAt))
    .limit(20);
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
  const [run] = await db
    .update(growthWorkflowRuns)
    .set({ status: "queued", attemptCount: 0, availableAt: now, finishedAt: null, updatedAt: now })
    .where(
      and(
        eq(growthWorkflowRuns.id, id),
        eq(growthWorkflowRuns.orgId, orgId),
        eq(growthWorkflowRuns.status, "dead_letter"),
      ),
    )
    .returning({ id: growthWorkflowRuns.id });
  if (run) {
    await logEvent({
      orgId,
      actorId: userId,
      action: "console.growth.integration.event_retried",
      resourceType: "growth_workflow_run",
      resourceId: run.id,
    });
  }
  revalidatePath("/growth/integrations");
}
