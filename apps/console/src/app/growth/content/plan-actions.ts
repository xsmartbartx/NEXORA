"use server";

import { and, eq, inArray, sql } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import { db, growthContentItems, growthContentVersions } from "@nexora/database";
import { logEventWithExecutor } from "@nexora/telemetry";
import { revalidatePath } from "next/cache";
import { isPlanDate, isPublishedAddress } from "@/lib/growth/content-plan";

function text(formData: FormData, field: string): string {
  const value = formData.get(field);
  return typeof value === "string" ? value.trim() : "";
}

type ItemChange = Partial<typeof growthContentItems.$inferInsert>;

/**
 * Changes an item of the caller's organisation while it has one of the `statuses`, and logs it.
 * An item that is gone or has moved on meanwhile stays as it is; the refreshed page shows why.
 */
async function changeItem(
  formData: FormData,
  statuses: string[],
  event: string,
  change: (version: number) => ItemChange,
): Promise<void> {
  const { orgId, userId } = await requireOrg();
  const itemId = text(formData, "contentItemId");

  await db.transaction(async (tx) => {
    // The lock revisions and approvals take, so the version read here is still the latest one.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${orgId}), hashtext(${itemId}))`);
    const ofItem = and(
      eq(sql`${growthContentItems.id}::text`, itemId),
      eq(growthContentItems.orgId, orgId),
      inArray(growthContentItems.status, statuses),
    );
    const [latest] = await tx
      .select({ version: sql<number>`max(${growthContentVersions.version})::int` })
      .from(growthContentItems)
      .innerJoin(
        growthContentVersions,
        eq(growthContentVersions.contentItemId, growthContentItems.id),
      )
      .where(ofItem)
      .groupBy(growthContentItems.id);
    if (!latest) return;
    await tx
      .update(growthContentItems)
      .set({ ...change(latest.version), updatedAt: new Date() })
      .where(ofItem);
    await logEventWithExecutor(
      {
        orgId,
        actorId: userId,
        action: `console.growth.content.${event}`,
        resourceType: "growth_content_item",
        resourceId: itemId,
        metadata: { version: latest.version },
      },
      tx,
    );
  });
  revalidatePath("/growth", "layout");
}

/** Sets the day an item should go out, or clears it. */
export async function planContent(formData: FormData): Promise<void> {
  const plannedFor = text(formData, "plannedFor");
  if (plannedFor && !isPlanDate(plannedFor)) throw new Error("The planned day is not a date");
  await changeItem(formData, ["draft", "in_review", "approved"], "planned", () => ({
    plannedFor: plannedFor || null,
  }));
}

/** Records that a person published the approved version somewhere. */
export async function recordContentPublished(formData: FormData): Promise<void> {
  const publishedUrl = text(formData, "publishedUrl");
  if (publishedUrl && !isPublishedAddress(publishedUrl)) {
    throw new Error("The address must start with https://");
  }
  await changeItem(formData, ["approved"], "published_recorded", (version) => ({
    plannedFor: null,
    publishedAt: new Date(),
    publishedVersion: version,
    publishedUrl: publishedUrl || null,
  }));
}

/** An item in review stays: its reviewer still has a decision to make. */
export async function archiveContent(formData: FormData): Promise<void> {
  await changeItem(formData, ["draft", "approved"], "archived", () => ({
    status: "archived",
    plannedFor: null,
  }));
}

/** Back to draft: an item that was put away needs a new approval. */
export async function restoreContent(formData: FormData): Promise<void> {
  await changeItem(formData, ["archived"], "restored", () => ({ status: "draft" }));
}
