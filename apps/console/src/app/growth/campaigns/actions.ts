"use server";

import { and, count, eq, or, sql } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import { db, growthCampaigns, growthContentItems, growthLeads } from "@nexora/database";
import { logEventWithExecutor } from "@nexora/telemetry";
import { revalidatePath } from "next/cache";
import { queueGrowthEvent } from "@/lib/growth/events";
import {
  CAMPAIGN_FIELDS,
  campaignLabel,
  canChangeStatus,
  freeLabel,
  isCampaignStatus,
  parseCampaignForm,
  type CampaignFormValues,
} from "@/lib/growth/campaigns";

export interface CampaignFormState {
  error: string | null;
  /** What was submitted, to fill the form again after an error. */
  values?: CampaignFormValues;
  /** Goes up with each successful save, so the form remounts with the stored values. */
  saves: number;
}

function text(formData: FormData, field: string): string {
  const value = formData.get(field);
  return typeof value === "string" ? value.trim() : "";
}

function refresh() {
  revalidatePath("/growth", "layout");
}

async function queueCampaignAutomationEvent(
  executor: Pick<typeof db, "insert">,
  orgId: string,
  userId: string,
  campaignId: string,
  event: "campaign.created" | "campaign.updated" | "campaign.status_changed",
): Promise<void> {
  await queueGrowthEvent(executor, {
    orgId,
    event,
    resourceId: campaignId,
    actorId: userId,
    trigger: "manual",
  });
}

/** Creates a campaign, or updates the one named by `campaignId`. */
export async function saveCampaign(
  previous: CampaignFormState,
  formData: FormData,
): Promise<CampaignFormState> {
  const { orgId, userId } = await requireOrg();
  const values = Object.fromEntries(
    CAMPAIGN_FIELDS.map((field) => [field, text(formData, field)]),
  ) as CampaignFormValues;
  const parsed = parseCampaignForm(values);
  if (parsed.error !== null) return { error: parsed.error, values, saves: previous.saves };

  const { campaign } = parsed;
  const campaignId = text(formData, "campaignId");
  const metadata = { currency: campaign.currency, hasBudget: campaign.budgetCents !== null };

  const found = await db.transaction(async (tx) => {
    let savedId: string | undefined;
    if (campaignId) {
      const [updated] = await tx
        .update(growthCampaigns)
        .set({ ...campaign, updatedAt: new Date() })
        // Compared as text, so an id that is not a UUID is "not found" instead of a query error.
        .where(
          and(eq(sql`${growthCampaigns.id}::text`, campaignId), eq(growthCampaigns.orgId, orgId)),
        )
        .returning({ id: growthCampaigns.id });
      savedId = updated?.id;
    } else {
      // Two campaigns saved at the same moment must not pick the same free label.
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext('growth_campaigns'), hashtext(${orgId}))`,
      );
      const existing = await tx
        .select({ label: growthCampaigns.utmCampaign })
        .from(growthCampaigns)
        .where(eq(growthCampaigns.orgId, orgId));
      const utmCampaign = freeLabel(
        campaignLabel(campaign.name),
        new Set(existing.map((row) => row.label)),
      );
      const [created] = await tx
        .insert(growthCampaigns)
        .values({ ...campaign, orgId, ownerId: userId, utmCampaign })
        .returning({ id: growthCampaigns.id });
      savedId = created?.id;
    }
    if (!savedId) return false;
    await logEventWithExecutor(
      {
        orgId,
        actorId: userId,
        action: `console.growth.campaign.${campaignId ? "updated" : "created"}`,
        resourceType: "growth_campaign",
        resourceId: savedId,
        metadata,
      },
      tx,
    );
    await queueCampaignAutomationEvent(
      tx,
      orgId,
      userId,
      savedId,
      campaignId ? "campaign.updated" : "campaign.created",
    );
    return true;
  });
  if (!found) {
    return { error: "This campaign no longer exists.", values, saves: previous.saves };
  }

  refresh();
  return { error: null, saves: previous.saves + 1 };
}

/** Moves a campaign from the status the person saw; does nothing if it changed meanwhile. */
export async function changeCampaignStatus(formData: FormData): Promise<void> {
  const { orgId, userId } = await requireOrg();
  const campaignId = text(formData, "campaignId");
  const from = formData.get("from");
  const to = formData.get("to");
  if (!isCampaignStatus(from) || !isCampaignStatus(to) || !canChangeStatus(from, to)) {
    throw new Error("A campaign cannot change its status this way");
  }

  await db.transaction(async (tx) => {
    const [changed] = await tx
      .update(growthCampaigns)
      .set({ status: to, updatedAt: new Date() })
      .where(
        and(
          eq(sql`${growthCampaigns.id}::text`, campaignId),
          eq(growthCampaigns.orgId, orgId),
          eq(growthCampaigns.status, from),
        ),
      )
      .returning({ id: growthCampaigns.id });
    if (!changed) return;
    await logEventWithExecutor(
      {
        orgId,
        actorId: userId,
        action: "console.growth.campaign.status_changed",
        resourceType: "growth_campaign",
        resourceId: changed.id,
        metadata: { from, to },
      },
      tx,
    );
    await queueCampaignAutomationEvent(tx, orgId, userId, changed.id, "campaign.status_changed");
  });
  refresh();
}

/** How many leads and content items belong to each campaign, by campaign id. */
export async function countCampaignResults() {
  const { orgId } = await requireOrg();
  const [leads, content] = await Promise.all([
    db
      .select({ campaignId: growthCampaigns.id, total: count() })
      .from(growthCampaigns)
      .innerJoin(
        growthLeads,
        and(
          eq(growthLeads.orgId, orgId),
          // Chosen by hand, or named by the link the lead came from.
          or(
            eq(growthLeads.campaignId, growthCampaigns.id),
            and(
              sql`${growthLeads.campaignId} is null`,
              eq(sql`lower(${growthLeads.utmCampaign})`, growthCampaigns.utmCampaign),
            ),
          ),
        ),
      )
      .where(eq(growthCampaigns.orgId, orgId))
      .groupBy(growthCampaigns.id),
    db
      .select({ campaignId: growthContentItems.campaignId, total: count() })
      .from(growthContentItems)
      .where(eq(growthContentItems.orgId, orgId))
      .groupBy(growthContentItems.campaignId),
  ]);
  return {
    leads: new Map(leads.map((row) => [row.campaignId, row.total])),
    content: new Map(content.map((row) => [row.campaignId, row.total])),
  };
}
