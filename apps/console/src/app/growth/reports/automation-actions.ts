"use server";

import { and, desc, eq } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import {
  db,
  growthReportDeliveries,
  growthReportSchedules,
  growthReportSubscribers,
  growthSettings,
} from "@nexora/database";
import { logEventWithExecutor } from "@nexora/telemetry";
import { revalidatePath } from "next/cache";
import { memberEmail } from "@/lib/growth/deliveries";
import { isEmailConfigured } from "@/lib/growth/mailer";
import { SCHEDULED_REPORT_TYPES } from "@/lib/growth/periods";
import { parseRetentionDays } from "./report-window";

export async function getReportAutomation() {
  const { orgId, userId, orgRole } = await requireOrg();
  const [schedules, [settings], [subscription], [lastDelivery]] = await Promise.all([
    db
      .select({
        reportType: growthReportSchedules.reportType,
        enabled: growthReportSchedules.enabled,
      })
      .from(growthReportSchedules)
      .where(eq(growthReportSchedules.orgId, orgId)),
    db
      .select({ retentionDays: growthSettings.reportRetentionDays })
      .from(growthSettings)
      .where(eq(growthSettings.orgId, orgId)),
    db
      .select({ id: growthReportSubscribers.id })
      .from(growthReportSubscribers)
      .where(
        and(eq(growthReportSubscribers.orgId, orgId), eq(growthReportSubscribers.userId, userId)),
      ),
    db
      .select({
        status: growthReportDeliveries.status,
        sentAt: growthReportDeliveries.sentAt,
        createdAt: growthReportDeliveries.createdAt,
      })
      .from(growthReportDeliveries)
      .where(
        and(eq(growthReportDeliveries.orgId, orgId), eq(growthReportDeliveries.userId, userId)),
      )
      .orderBy(desc(growthReportDeliveries.createdAt))
      .limit(1),
  ]);
  const isEnabled = (type: string) => schedules.some((s) => s.reportType === type && s.enabled);
  return {
    canManage: orgRole === "org:admin",
    weekly: isEnabled("weekly_growth"),
    monthly: isEnabled("monthly_growth"),
    retentionDays: settings?.retentionDays ?? null,
    emailAvailable: isEmailConfigured(),
    emailMe: Boolean(subscription),
    lastDelivery: lastDelivery ?? null,
  };
}

/** Which reports run by themselves and how long reports are kept. Admins only: retention deletes data. */
export async function saveReportAutomation(formData: FormData): Promise<void> {
  const { orgId, userId, orgRole } = await requireOrg();
  if (orgRole !== "org:admin") {
    throw new Error("Only organisation admins can change automatic reports.");
  }
  const enabled = {
    weekly_growth: formData.get("weekly") === "on",
    monthly_growth: formData.get("monthly") === "on",
  };
  const retentionDays = parseRetentionDays(formData.get("retentionDays"));
  const updatedAt = new Date();

  await db.transaction(async (tx) => {
    for (const reportType of SCHEDULED_REPORT_TYPES) {
      const values = { enabled: enabled[reportType], updatedBy: userId, updatedAt };
      await tx
        .insert(growthReportSchedules)
        .values({ orgId, reportType, ...values })
        .onConflictDoUpdate({
          target: [growthReportSchedules.orgId, growthReportSchedules.reportType],
          set: values,
        });
    }
    const settings = { reportRetentionDays: retentionDays, updatedBy: userId, updatedAt };
    await tx
      .insert(growthSettings)
      .values({ orgId, ...settings })
      .onConflictDoUpdate({ target: growthSettings.orgId, set: settings });
    await logEventWithExecutor(
      {
        orgId,
        actorId: userId,
        action: "console.growth.report.automation_updated",
        resourceType: "growth_settings",
        resourceId: orgId,
        metadata: {
          weekly: enabled.weekly_growth,
          monthly: enabled.monthly_growth,
          retentionDays,
        },
      },
      tx,
    );
  });
  revalidatePath("/growth/reports");
}

/** Members switch report emails on and off for themselves, never for each other. */
export async function setReportEmail(formData: FormData): Promise<void> {
  const { orgId, userId } = await requireOrg();
  if (formData.get("emailMe") === "on") {
    if (!isEmailConfigured()) throw new Error("Report emails are not set up yet.");
    if (!(await memberEmail(orgId, userId))) {
      throw new Error("Verify your account's primary email address first.");
    }
    await db.insert(growthReportSubscribers).values({ orgId, userId }).onConflictDoNothing();
  } else {
    await db
      .delete(growthReportSubscribers)
      .where(
        and(eq(growthReportSubscribers.orgId, orgId), eq(growthReportSubscribers.userId, userId)),
      );
  }
  revalidatePath("/growth/reports");
}
