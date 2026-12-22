"use server";

import { and, count, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import {
  auditEvents,
  db,
  growthCampaigns,
  growthLeads,
  growthLeadTouchpoints,
} from "@nexora/database";
import { logEventWithExecutor } from "@nexora/telemetry";
import { revalidatePath } from "next/cache";
import { type GrowthEvent, queueGrowthEvent } from "@/lib/growth/events";
import {
  consentTime,
  containsPattern,
  isLeadStage,
  isTouchpointType,
  LEAD_FIELDS,
  type LeadFormValues,
  type LeadStage,
  parseLeadForm,
} from "@/lib/growth/leads";

const PAGE_SIZE = 100;
const STAGE_CHANGED = "console.growth.lead.stage_updated";
const EDITED = "console.growth.lead.updated";

export interface LeadFormState {
  error: string | null;
  /** What was submitted, to fill the form again after an error. */
  values?: LeadFormValues;
  /** Goes up with each successful save, so the form remounts with the stored values. */
  saves: number;
}

export interface LeadHistoryEntry {
  at: string;
  kind: "touchpoint" | "stage" | "edit";
  /** A touchpoint type or a stage; null for an edit. */
  value: string | null;
  source: string | null;
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

function text(formData: FormData, field: string): string {
  const value = formData.get(field);
  return typeof value === "string" ? value.trim() : "";
}

const isLead = (orgId: string, leadId: string) =>
  // Compared as text, so an id that is not a UUID is "not found" instead of a query error.
  and(eq(sql`${growthLeads.id}::text`, leadId), eq(growthLeads.orgId, orgId));

/** The audit entry and the event for the automation, in the transaction of the change itself. */
async function record(
  tx: Transaction,
  input: {
    orgId: string;
    userId: string;
    leadId: string;
    action: string;
    event: GrowthEvent | null;
    metadata: Record<string, unknown>;
  },
): Promise<void> {
  const { orgId, userId, leadId, action, event, metadata } = input;
  await logEventWithExecutor(
    { orgId, actorId: userId, action, resourceType: "growth_lead", resourceId: leadId, metadata },
    tx,
  );
  if (event) {
    await queueGrowthEvent(tx, {
      orgId,
      event,
      resourceId: leadId,
      actorId: userId,
      trigger: "manual",
    });
  }
}

/** The organisation's newest leads that match, each with its history, and how many match in all. */
export async function listGrowthLeads(filter: { search: string; stage: LeadStage | null }) {
  const { orgId, orgRole } = await requireOrg();
  const pattern = containsPattern(filter.search);
  const matches = and(
    eq(growthLeads.orgId, orgId),
    filter.stage ? eq(growthLeads.stage, filter.stage) : undefined,
    filter.search
      ? or(
          ilike(growthLeads.email, pattern),
          ilike(growthLeads.name, pattern),
          ilike(growthLeads.company, pattern),
        )
      : undefined,
  );
  const [rows, [matching]] = await Promise.all([
    db
      .select()
      .from(growthLeads)
      .where(matches)
      .orderBy(desc(growthLeads.createdAt))
      .limit(PAGE_SIZE),
    db.select({ total: count() }).from(growthLeads).where(matches),
  ]);

  const ids = rows.map((row) => row.id);
  const [touchpoints, changes] = ids.length
    ? await Promise.all([
        db
          .select()
          .from(growthLeadTouchpoints)
          .where(
            and(eq(growthLeadTouchpoints.orgId, orgId), inArray(growthLeadTouchpoints.leadId, ids)),
          ),
        db
          .select()
          .from(auditEvents)
          .where(
            and(
              eq(auditEvents.orgId, orgId),
              inArray(auditEvents.action, [STAGE_CHANGED, EDITED]),
              inArray(auditEvents.resourceId, ids),
            ),
          ),
      ])
    : [[], []];

  const history = new Map<string, LeadHistoryEntry[]>(ids.map((id) => [id, []]));
  for (const row of touchpoints) {
    history.get(row.leadId)?.push({
      at: row.occurredAt.toISOString(),
      kind: "touchpoint",
      value: row.touchpointType,
      source: row.source ?? row.utmSource,
    });
  }
  for (const row of changes) {
    const stage = (row.metadata as { stage?: unknown } | null)?.stage;
    history.get(row.resourceId ?? "")?.push({
      at: row.createdAt.toISOString(),
      kind: row.action === EDITED ? "edit" : "stage",
      value: typeof stage === "string" ? stage : null,
      source: null,
    });
  }

  return {
    canDelete: orgRole === "org:admin",
    total: matching?.total ?? 0,
    leads: rows.map((row) => ({
      ...row,
      history: (history.get(row.id) ?? []).sort((a, b) => b.at.localeCompare(a.at)),
    })),
  };
}

/** Adds a lead, or changes the one named by `leadId`. Never emails anyone. */
export async function saveGrowthLead(
  previous: LeadFormState,
  formData: FormData,
): Promise<LeadFormState> {
  const { orgId, userId } = await requireOrg();
  const values = Object.fromEntries(
    Object.keys(LEAD_FIELDS).map((field) => [field, text(formData, field)]),
  ) as LeadFormValues;
  const fail = (error: string): LeadFormState => ({ error, values, saves: previous.saves });

  const parsed = parseLeadForm(values);
  if (parsed.error !== null) return fail(parsed.error);
  const { lead } = parsed;
  const leadId = text(formData, "leadId");
  const now = new Date();

  const error = await db.transaction(async (tx) => {
    if (lead.campaignId) {
      const [campaign] = await tx
        .select({ id: growthCampaigns.id })
        .from(growthCampaigns)
        .where(
          and(
            eq(sql`${growthCampaigns.id}::text`, lead.campaignId),
            eq(growthCampaigns.orgId, orgId),
          ),
        );
      if (!campaign) return "This campaign no longer exists. Choose another one.";
    }

    if (leadId) {
      const [stored] = await tx
        .select()
        .from(growthLeads)
        .where(isLead(orgId, leadId))
        .for("update");
      if (!stored) return "This lead no longer exists.";
      const changed = {
        ...lead,
        consentAt: consentTime(lead, stored, now),
      };
      await tx
        .update(growthLeads)
        .set({ ...changed, updatedAt: now })
        .where(eq(growthLeads.id, stored.id));
      await record(tx, {
        orgId,
        userId,
        leadId: stored.id,
        action: EDITED,
        event: "lead.updated",
        // Names of fields only: the audit log outlives a deleted lead.
        metadata: {
          fields: Object.keys(lead).filter(
            (field) => lead[field as keyof typeof lead] !== stored[field as keyof typeof lead],
          ),
          consentStatus: lead.consentStatus,
        },
      });
      return null;
    }

    const { source, medium, campaignId, consentStatus } = lead;
    const [created] = await tx
      .insert(growthLeads)
      .values({ ...lead, orgId, consentAt: consentTime(lead, null, now), createdBy: userId })
      .returning({ id: growthLeads.id });
    if (!created) throw new Error("Lead could not be created");
    await tx.insert(growthLeadTouchpoints).values({
      orgId,
      leadId: created.id,
      touchpointType: "lead_created",
      source,
      medium,
      campaignId,
      utmSource: lead.utmSource,
      utmMedium: lead.utmMedium,
      utmCampaign: lead.utmCampaign,
      utmContent: lead.utmContent,
      utmTerm: lead.utmTerm,
    });
    await record(tx, {
      orgId,
      userId,
      leadId: created.id,
      action: "console.growth.lead.created",
      event: "lead.created",
      metadata: { source, medium, campaignId, consentStatus },
    });
    return null;
  });
  if (error) return fail(error);

  revalidatePath("/growth", "layout");
  return { error: null, saves: previous.saves + 1 };
}

export async function updateGrowthLeadStage(formData: FormData): Promise<void> {
  const { orgId, userId } = await requireOrg();
  const stage = text(formData, "stage");
  if (!isLeadStage(stage)) throw new Error("Unsupported lead stage");

  await db.transaction(async (tx) => {
    const [changed] = await tx
      .update(growthLeads)
      .set({ stage, updatedAt: new Date() })
      .where(and(isLead(orgId, text(formData, "leadId")), sql`${growthLeads.stage} <> ${stage}`))
      .returning({ id: growthLeads.id });
    if (!changed) return;
    await record(tx, {
      orgId,
      userId,
      leadId: changed.id,
      action: STAGE_CHANGED,
      event: "lead.updated",
      metadata: { stage },
    });
  });
  revalidatePath("/growth", "layout");
}

/** Adds an interaction to the lead's history. It happened now: nobody can backdate one. */
export async function recordGrowthLeadTouchpoint(formData: FormData): Promise<void> {
  const { orgId, userId } = await requireOrg();
  const touchpointType = text(formData, "touchpointType");
  if (!isTouchpointType(touchpointType)) throw new Error("Unsupported touchpoint type");
  const source = text(formData, "source").slice(0, LEAD_FIELDS.source) || null;
  const medium = text(formData, "medium").slice(0, LEAD_FIELDS.medium) || null;

  await db.transaction(async (tx) => {
    const [lead] = await tx
      .select({ id: growthLeads.id })
      .from(growthLeads)
      .where(isLead(orgId, text(formData, "leadId")));
    if (!lead) return;
    await tx
      .insert(growthLeadTouchpoints)
      .values({ orgId, leadId: lead.id, touchpointType, source, medium });
    await record(tx, {
      orgId,
      userId,
      leadId: lead.id,
      action: "console.growth.lead.touchpoint_recorded",
      event: null,
      metadata: { touchpointType, source, medium },
    });
  });
  revalidatePath("/growth", "layout");
}

/** Erases a lead and its touchpoints for good, e.g. when the person asks for it. Admins only. */
export async function deleteGrowthLead(formData: FormData): Promise<void> {
  const { orgId, userId, orgRole } = await requireOrg();
  if (orgRole !== "org:admin") throw new Error("Only organisation admins can delete leads");

  await db.transaction(async (tx) => {
    const [deleted] = await tx
      .delete(growthLeads)
      .where(isLead(orgId, text(formData, "leadId")))
      .returning({ id: growthLeads.id });
    if (!deleted) return;
    await record(tx, {
      orgId,
      userId,
      leadId: deleted.id,
      action: "console.growth.lead.deleted",
      event: "lead.deleted",
      metadata: {},
    });
  });
  revalidatePath("/growth", "layout");
}
