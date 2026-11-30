import { and, asc, eq, inArray, lt, lte, sql } from "drizzle-orm";
import {
  db,
  growthApprovals,
  growthContentItems,
  growthContentVersions,
  growthIntegrations,
  growthWorkflowRuns,
  type GrowthWorkflowRun,
} from "@nexora/database";

export const WORKFLOW_DEFINITIONS = {
  "growth.report.snapshot": {
    label: "Growth report snapshot",
    executionClass: "internal",
    requiresApproval: false,
  },
  "growth.analytics.aggregate": {
    label: "Growth analytics aggregation",
    executionClass: "internal",
    requiresApproval: false,
  },
  "growth.content.prepare": {
    label: "Prepare content draft",
    executionClass: "internal",
    requiresApproval: false,
  },
  "growth.crm.segment.refresh": {
    label: "Refresh CRM segment",
    executionClass: "internal",
    requiresApproval: false,
  },
  "growth.content.publish": {
    label: "Publish approved content",
    executionClass: "external",
    requiresApproval: true,
  },
  "growth.email.send": {
    label: "Send approved email",
    executionClass: "external",
    requiresApproval: true,
  },
  "growth.social.publish": {
    label: "Publish approved social content",
    executionClass: "external",
    requiresApproval: true,
  },
} as const;

export type WorkflowKey = keyof typeof WORKFLOW_DEFINITIONS;
export type WorkflowTrigger = "manual" | "webhook" | "schedule" | "approval";
export type WorkflowDefinition = (typeof WORKFLOW_DEFINITIONS)[WorkflowKey];

export interface EnqueueWorkflowRunInput {
  orgId: string;
  workflowKey: WorkflowKey;
  triggerType: WorkflowTrigger;
  idempotencyKey: string;
  createdBy: string;
  integrationId?: string;
  approvalId?: string;
  contentVersionId?: string;
  resourceType?: string;
  resourceId?: string;
  availableAt?: Date;
  maxAttempts?: number;
}

export interface EnqueueWorkflowRunResult {
  id: string;
  duplicate: boolean;
}

export interface ClaimWorkflowRunInput {
  workerId: string;
  leaseMs?: number;
}

export interface WorkflowLeaseInput {
  runId: string;
  leaseToken: string;
}

const INTERNAL_WORKFLOWS = Object.entries(WORKFLOW_DEFINITIONS)
  .filter(([, definition]) => definition.executionClass === "internal")
  .map(([key]) => key as WorkflowKey);

function assertIdentifier(value: string, label: string, maxLength = 160) {
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) {
    throw new Error(`Invalid ${label}`);
  }
  return normalized;
}

function normalizeLeaseMs(value = 60_000) {
  if (!Number.isInteger(value) || value < 10_000 || value > 10 * 60_000) {
    throw new Error("Lease duration must be between 10 seconds and 10 minutes");
  }
  return value;
}

function sanitizeErrorCode(value: string) {
  return /^[a-zA-Z0-9:_-]{1,80}$/.test(value) ? value.toLowerCase() : "worker_error";
}

/**
 * Enqueues only registered workflow keys. External side-effect workflows are
 * deliberately not executable in this release; they remain approval-gated
 * definitions until provider adapters and egress controls are reviewed.
 */
export async function enqueueWorkflowRun(
  input: EnqueueWorkflowRunInput,
): Promise<EnqueueWorkflowRunResult> {
  const definition = WORKFLOW_DEFINITIONS[input.workflowKey];
  if (!definition) throw new Error("Unsupported workflow");
  if (definition.executionClass === "external") {
    throw new Error("External workflow execution is not enabled");
  }

  const idempotencyKey = assertIdentifier(input.idempotencyKey, "idempotency key");
  const createdBy = assertIdentifier(input.createdBy, "creator", 200);
  const maxAttempts = input.maxAttempts ?? 5;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 10) {
    throw new Error("maxAttempts must be between 1 and 10");
  }

  if (definition.requiresApproval) {
    if (!input.approvalId || !input.contentVersionId) {
      throw new Error("This workflow requires an approved content version");
    }
    const [approved] = await db
      .select({ id: growthApprovals.id })
      .from(growthApprovals)
      .innerJoin(
        growthContentVersions,
        eq(growthContentVersions.id, growthApprovals.contentVersionId),
      )
      .innerJoin(
        growthContentItems,
        eq(growthContentItems.id, growthContentVersions.contentItemId),
      )
      .where(
        and(
          eq(growthApprovals.id, input.approvalId),
          eq(growthApprovals.orgId, input.orgId),
          eq(growthApprovals.contentVersionId, input.contentVersionId),
          eq(growthApprovals.status, "approved"),
          eq(growthContentVersions.orgId, input.orgId),
          eq(growthContentItems.orgId, input.orgId),
          sql`not exists (
            select 1 from growth_content_versions newer
            where newer.content_item_id = ${growthContentVersions.contentItemId}
              and newer.version > ${growthContentVersions.version}
          )`,
        ),
      )
      .limit(1);
    if (!approved) throw new Error("Approval is missing, invalid or superseded");
  }

  if (input.integrationId) {
    const [integration] = await db
      .select({ id: growthIntegrations.id })
      .from(growthIntegrations)
      .where(
        and(
          eq(growthIntegrations.id, input.integrationId),
          eq(growthIntegrations.orgId, input.orgId),
          eq(growthIntegrations.status, "connected"),
        ),
      )
      .limit(1);
    if (!integration) throw new Error("Integration is not connected to this organisation");
  }

  const values = {
    orgId: input.orgId,
    workflowKey: input.workflowKey,
    triggerType: input.triggerType,
    idempotencyKey,
    createdBy,
    integrationId: input.integrationId ?? null,
    approvalId: input.approvalId ?? null,
    contentVersionId: input.contentVersionId ?? null,
    requiresApproval: definition.requiresApproval,
    resourceType: input.resourceType?.slice(0, 80) ?? null,
    resourceId: input.resourceId?.slice(0, 180) ?? null,
    availableAt: input.availableAt ?? new Date(),
    maxAttempts,
  };

  const [created] = await db
    .insert(growthWorkflowRuns)
    .values(values)
    .onConflictDoNothing()
    .returning({ id: growthWorkflowRuns.id });

  if (created) return { id: created.id, duplicate: false };

  const [existing] = await db
    .select({
      id: growthWorkflowRuns.id,
      workflowKey: growthWorkflowRuns.workflowKey,
      integrationId: growthWorkflowRuns.integrationId,
      approvalId: growthWorkflowRuns.approvalId,
      contentVersionId: growthWorkflowRuns.contentVersionId,
      resourceType: growthWorkflowRuns.resourceType,
      resourceId: growthWorkflowRuns.resourceId,
    })
    .from(growthWorkflowRuns)
    .where(
      and(
        eq(growthWorkflowRuns.orgId, input.orgId),
        eq(growthWorkflowRuns.idempotencyKey, idempotencyKey),
      ),
    )
    .limit(1);

  if (!existing) throw new Error("Workflow enqueue failed");
  const sameRequest =
    existing.workflowKey === values.workflowKey &&
    existing.integrationId === values.integrationId &&
    existing.approvalId === values.approvalId &&
    existing.contentVersionId === values.contentVersionId &&
    existing.resourceType === values.resourceType &&
    existing.resourceId === values.resourceId;
  if (!sameRequest) throw new Error("Idempotency key was already used for a different request");

  return { id: existing.id, duplicate: true };
}

/**
 * Claims one due internal job using SELECT ... FOR UPDATE SKIP LOCKED. The
 * lease token is returned to the worker and must accompany every mutation.
 * External side-effect workflows are excluded until provider executors ship.
 */
export async function claimNextWorkflowRun(
  input: ClaimWorkflowRunInput,
): Promise<GrowthWorkflowRun | null> {
  const workerId = assertIdentifier(input.workerId, "worker ID", 100);
  const leaseMs = normalizeLeaseMs(input.leaseMs);
  const now = new Date();
  const leaseToken = crypto.randomUUID();
  const leaseExpiresAt = new Date(now.getTime() + leaseMs);

  return db.transaction(async (tx) => {
    const [candidate] = await tx
      .select({ id: growthWorkflowRuns.id })
      .from(growthWorkflowRuns)
      .where(
        and(
          eq(growthWorkflowRuns.status, "queued"),
          lte(growthWorkflowRuns.availableAt, now),
          lt(growthWorkflowRuns.attemptCount, growthWorkflowRuns.maxAttempts),
          inArray(growthWorkflowRuns.workflowKey, INTERNAL_WORKFLOWS),
          sql`(
            ${growthWorkflowRuns.integrationId} is null
            or exists (
              select 1 from growth_integrations integration
              where integration.id = ${growthWorkflowRuns.integrationId}
                and integration.org_id = ${growthWorkflowRuns.orgId}
                and integration.status = 'connected'
            )
          )`,
          sql`(
            not ${growthWorkflowRuns.requiresApproval}
            or exists (
              select 1
              from growth_approvals approval
              join growth_content_versions version
                on version.id = approval.content_version_id
              join growth_content_items item
                on item.id = version.content_item_id
              where approval.id = ${growthWorkflowRuns.approvalId}
                and approval.org_id = ${growthWorkflowRuns.orgId}
                and approval.content_version_id = ${growthWorkflowRuns.contentVersionId}
                and approval.status = 'approved'
                and version.org_id = ${growthWorkflowRuns.orgId}
                and item.org_id = ${growthWorkflowRuns.orgId}
                and not exists (
                  select 1 from growth_content_versions newer
                  where newer.content_item_id = version.content_item_id
                    and newer.version > version.version
                )
            )
          )`,
        ),
      )
      .orderBy(asc(growthWorkflowRuns.availableAt), asc(growthWorkflowRuns.createdAt))
      .limit(1)
      .for("update", { skipLocked: true });

    if (!candidate) return null;

    const [claimed] = await tx
      .update(growthWorkflowRuns)
      .set({
        status: "running",
        claimedBy: workerId,
        leaseToken,
        leaseExpiresAt,
        lastHeartbeatAt: now,
        startedAt: now,
        attemptCount: sql`${growthWorkflowRuns.attemptCount} + 1`,
        updatedAt: now,
        errorCode: null,
      })
      .where(
        and(
          eq(growthWorkflowRuns.id, candidate.id),
          eq(growthWorkflowRuns.status, "queued"),
        ),
      )
      .returning();

    return claimed ?? null;
  });
}

/** Extends a live lease; stale or foreign tokens cannot renew another worker's job. */
export async function heartbeatWorkflowRun(
  input: WorkflowLeaseInput & { leaseMs?: number },
): Promise<boolean> {
  const now = new Date();
  const rows = await db
    .update(growthWorkflowRuns)
    .set({
      lastHeartbeatAt: now,
      leaseExpiresAt: new Date(now.getTime() + normalizeLeaseMs(input.leaseMs)),
      updatedAt: now,
    })
    .where(
      and(
        eq(growthWorkflowRuns.id, input.runId),
        eq(growthWorkflowRuns.status, "running"),
        eq(growthWorkflowRuns.leaseToken, input.leaseToken),
        sql`${growthWorkflowRuns.leaseExpiresAt} > ${now}`,
      ),
    )
    .returning({ id: growthWorkflowRuns.id });
  return rows.length === 1;
}

/** Completes a job only when the caller still owns its unexpired lease. */
export async function completeWorkflowRun(input: WorkflowLeaseInput): Promise<boolean> {
  const now = new Date();
  const rows = await db
    .update(growthWorkflowRuns)
    .set({
      status: "succeeded",
      finishedAt: now,
      updatedAt: now,
      claimedBy: null,
      leaseToken: null,
      leaseExpiresAt: null,
      lastHeartbeatAt: null,
      errorCode: null,
    })
    .where(
      and(
        eq(growthWorkflowRuns.id, input.runId),
        eq(growthWorkflowRuns.status, "running"),
        eq(growthWorkflowRuns.leaseToken, input.leaseToken),
        sql`${growthWorkflowRuns.leaseExpiresAt} > ${now}`,
      ),
    )
    .returning({ id: growthWorkflowRuns.id });
  return rows.length === 1;
}

/**
 * Retries transient failures with bounded exponential backoff. Error messages
 * are never persisted; only a constrained machine-readable error code is kept.
 */
export async function failWorkflowRun(
  input: WorkflowLeaseInput & { errorCode: string; retryable?: boolean },
): Promise<"retry_scheduled" | "dead_letter" | "failed" | "lease_lost"> {
  const now = new Date();
  const errorCode = sanitizeErrorCode(input.errorCode);
  return db.transaction(async (tx) => {
    const [run] = await tx
      .select({
        id: growthWorkflowRuns.id,
        attemptCount: growthWorkflowRuns.attemptCount,
        maxAttempts: growthWorkflowRuns.maxAttempts,
      })
      .from(growthWorkflowRuns)
      .where(
        and(
          eq(growthWorkflowRuns.id, input.runId),
          eq(growthWorkflowRuns.status, "running"),
          eq(growthWorkflowRuns.leaseToken, input.leaseToken),
          sql`${growthWorkflowRuns.leaseExpiresAt} > ${now}`,
        ),
      )
      .limit(1)
      .for("update");

    if (!run) return "lease_lost";

    const canRetry = input.retryable !== false && run.attemptCount < run.maxAttempts;
    const deadLetter = input.retryable !== false && !canRetry;
    const delayMs = Math.min(5_000 * 2 ** Math.max(0, run.attemptCount - 1), 15 * 60_000);
    const status = canRetry ? "queued" : deadLetter ? "dead_letter" : "failed";

    await tx
      .update(growthWorkflowRuns)
      .set({
        status,
        errorCode,
        availableAt: canRetry ? new Date(now.getTime() + delayMs) : now,
        finishedAt: canRetry ? null : now,
        claimedBy: null,
        leaseToken: null,
        leaseExpiresAt: null,
        lastHeartbeatAt: null,
        updatedAt: now,
      })
      .where(eq(growthWorkflowRuns.id, run.id));

    return canRetry ? "retry_scheduled" : deadLetter ? "dead_letter" : "failed";
  });
}

/**
 * Reclaims expired leases. This is at-least-once delivery: workers must use
 * the persisted idempotency key when calling downstream systems.
 */
export async function requeueExpiredWorkflowLeases(limit = 100): Promise<{
  requeued: number;
  deadLettered: number;
}> {
  if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
    throw new Error("Lease reaper limit must be between 1 and 500");
  }
  const now = new Date();

  return db.transaction(async (tx) => {
    const expired = await tx
      .select({
        id: growthWorkflowRuns.id,
        attemptCount: growthWorkflowRuns.attemptCount,
        maxAttempts: growthWorkflowRuns.maxAttempts,
      })
      .from(growthWorkflowRuns)
      .where(
        and(
          eq(growthWorkflowRuns.status, "running"),
          lte(growthWorkflowRuns.leaseExpiresAt, now),
        ),
      )
      .orderBy(asc(growthWorkflowRuns.leaseExpiresAt))
      .limit(limit)
      .for("update", { skipLocked: true });

    let requeued = 0;
    let deadLettered = 0;
    for (const run of expired) {
      const dead = run.attemptCount >= run.maxAttempts;
      await tx
        .update(growthWorkflowRuns)
        .set({
          status: dead ? "dead_letter" : "queued",
          errorCode: "lease_expired",
          availableAt: now,
          finishedAt: dead ? now : null,
          claimedBy: null,
          leaseToken: null,
          leaseExpiresAt: null,
          lastHeartbeatAt: null,
          updatedAt: now,
        })
        .where(
          and(
            eq(growthWorkflowRuns.id, run.id),
            eq(growthWorkflowRuns.status, "running"),
          ),
        );
      if (dead) deadLettered += 1;
      else requeued += 1;
    }

    return { requeued, deadLettered };
  });
}
