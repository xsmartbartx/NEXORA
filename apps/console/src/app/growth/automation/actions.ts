"use server";

import { count, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireOrg } from "@nexora/auth/server";
import { db, growthWorkflowRuns } from "@nexora/database";
import {
  enqueueWorkflowRun,
  WORKFLOW_DEFINITIONS,
  type WorkflowKey,
} from "@nexora/workflow-runtime";
import { logEvent } from "@nexora/telemetry";

const MANUAL_WORKFLOW_KEYS = Object.entries(WORKFLOW_DEFINITIONS)
  .filter(([, definition]) => definition.executionClass === "internal")
  .map(([key]) => key);

export async function listGrowthWorkflowRuns() {
  const { orgId } = await requireOrg();
  const [runs, grouped] = await Promise.all([
    db
      .select({
        id: growthWorkflowRuns.id,
        workflowKey: growthWorkflowRuns.workflowKey,
        triggerType: growthWorkflowRuns.triggerType,
        status: growthWorkflowRuns.status,
        attemptCount: growthWorkflowRuns.attemptCount,
        maxAttempts: growthWorkflowRuns.maxAttempts,
        availableAt: growthWorkflowRuns.availableAt,
        startedAt: growthWorkflowRuns.startedAt,
        finishedAt: growthWorkflowRuns.finishedAt,
        leaseExpiresAt: growthWorkflowRuns.leaseExpiresAt,
        claimedBy: growthWorkflowRuns.claimedBy,
        errorCode: growthWorkflowRuns.errorCode,
        createdAt: growthWorkflowRuns.createdAt,
      })
      .from(growthWorkflowRuns)
      .where(eq(growthWorkflowRuns.orgId, orgId))
      .orderBy(desc(growthWorkflowRuns.createdAt))
      .limit(40),
    db
      .select({ status: growthWorkflowRuns.status, total: count() })
      .from(growthWorkflowRuns)
      .where(eq(growthWorkflowRuns.orgId, orgId))
      .groupBy(growthWorkflowRuns.status),
  ]);

  const counts = Object.fromEntries(grouped.map((row) => [row.status, row.total]));
  return {
    runs,
    counts: {
      queued: counts.queued ?? 0,
      running: counts.running ?? 0,
      succeeded: counts.succeeded ?? 0,
      failed: counts.failed ?? 0,
      dead_letter: counts.dead_letter ?? 0,
      cancelled: counts.cancelled ?? 0,
    },
  };
}

export async function enqueueManualGrowthWorkflow(formData: FormData): Promise<void> {
  const { orgId, userId } = await requireOrg();
  const workflowKey = String(formData.get("workflowKey") ?? "");
  if (!MANUAL_WORKFLOW_KEYS.includes(workflowKey)) {
    throw new Error("Unsupported manual workflow");
  }

  const result = await enqueueWorkflowRun({
    orgId,
    workflowKey: workflowKey as WorkflowKey,
    triggerType: "manual",
    idempotencyKey: `console:${userId}:${crypto.randomUUID()}`,
    createdBy: userId,
  });

  await logEvent({
    orgId,
    actorId: userId,
    action: "console.growth.workflow.queued",
    resourceType: "growth_workflow_run",
    resourceId: result.id,
    metadata: { workflowKey, duplicate: result.duplicate },
  });

  revalidatePath("/growth/automation");
}
