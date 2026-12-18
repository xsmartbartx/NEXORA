"use server";

import { and, count, desc, eq, gte, lt } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import {
  auditEvents,
  db,
  growthApprovals,
  growthCampaigns,
  growthContentItems,
  growthExperiments,
  growthLeads,
  growthReportSnapshots,
} from "@nexora/database";
import { logEvent } from "@nexora/telemetry";
import { revalidatePath } from "next/cache";

const REPORT_TYPES = ["weekly_growth", "monthly_growth", "custom"] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseDate(value: FormDataEntryValue | null, label: string): Date {
  const raw = String(value ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new Error(`${label} must be a valid date`);
  }
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) {
    throw new Error(`${label} must be a valid date`);
  }
  return date;
}

/**
 * Create a reproducible operational snapshot. It intentionally excludes
 * contact fields and does not infer revenue, CAC, conversion or retention.
 */
export async function createGrowthReportFromForm(formData: FormData): Promise<void> {
  const { orgId, userId } = await requireOrg();
  const title = String(formData.get("title") ?? "").trim();
  const reportType = String(formData.get("reportType") ?? "custom");
  const periodStart = parseDate(formData.get("periodStart"), "Start date");
  const periodEnd = parseDate(formData.get("periodEnd"), "End date");
  const periodEndExclusive = new Date(periodEnd.getTime() + DAY_MS);
  const periodDays = (periodEndExclusive.getTime() - periodStart.getTime()) / DAY_MS;

  if (!title || title.length > 180) throw new Error("Report title must contain 1–180 characters");
  if (!(REPORT_TYPES as readonly string[]).includes(reportType)) {
    throw new Error("Unsupported report type");
  }
  if (periodEnd < periodStart) throw new Error("End date must be on or after the start date");
  if (periodDays > 366) throw new Error("Report period cannot exceed 366 days");
  if (reportType === "weekly_growth" && periodDays !== 7) {
    throw new Error("A weekly report must cover exactly seven calendar days");
  }
  if (reportType === "monthly_growth") {
    const lastDay = new Date(Date.UTC(periodEnd.getUTCFullYear(), periodEnd.getUTCMonth() + 1, 0));
    if (
      periodStart.getUTCDate() !== 1 ||
      periodStart.getUTCMonth() !== periodEnd.getUTCMonth() ||
      periodStart.getUTCFullYear() !== periodEnd.getUTCFullYear() ||
      periodEnd.getUTCDate() !== lastDay.getUTCDate()
    ) {
      throw new Error("A monthly report must cover one complete UTC calendar month");
    }
  }

  const [campaigns, content, approvals, leads, experiments, aiDrafts] = await Promise.all([
    db
      .select({ status: growthCampaigns.status, total: count() })
      .from(growthCampaigns)
      .where(
        and(
          eq(growthCampaigns.orgId, orgId),
          gte(growthCampaigns.createdAt, periodStart),
          lt(growthCampaigns.createdAt, periodEndExclusive),
        ),
      )
      .groupBy(growthCampaigns.status),
    db
      .select({ status: growthContentItems.status, total: count() })
      .from(growthContentItems)
      .where(
        and(
          eq(growthContentItems.orgId, orgId),
          gte(growthContentItems.createdAt, periodStart),
          lt(growthContentItems.createdAt, periodEndExclusive),
        ),
      )
      .groupBy(growthContentItems.status),
    db
      .select({ status: growthApprovals.status, total: count() })
      .from(growthApprovals)
      .where(
        and(
          eq(growthApprovals.orgId, orgId),
          gte(growthApprovals.requestedAt, periodStart),
          lt(growthApprovals.requestedAt, periodEndExclusive),
        ),
      )
      .groupBy(growthApprovals.status),
    db
      .select({ stage: growthLeads.stage, total: count() })
      .from(growthLeads)
      .where(
        and(
          eq(growthLeads.orgId, orgId),
          gte(growthLeads.createdAt, periodStart),
          lt(growthLeads.createdAt, periodEndExclusive),
        ),
      )
      .groupBy(growthLeads.stage),
    db
      .select({ status: growthExperiments.status, total: count() })
      .from(growthExperiments)
      .where(
        and(
          eq(growthExperiments.orgId, orgId),
          gte(growthExperiments.createdAt, periodStart),
          lt(growthExperiments.createdAt, periodEndExclusive),
        ),
      )
      .groupBy(growthExperiments.status),
    db
      .select({ total: count() })
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.orgId, orgId),
          eq(auditEvents.action, "console.growth.content.ai_draft_generated"),
          gte(auditEvents.createdAt, periodStart),
          lt(auditEvents.createdAt, periodEndExclusive),
        ),
      ),
  ]);

  const sum = (rows: { total: number }[]) => rows.reduce((value, row) => value + row.total, 0);
  const snapshot = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    period: {
      start: periodStart.toISOString(),
      end: new Date(periodEndExclusive.getTime() - 1).toISOString(),
      timezone: "UTC",
    },
    scope: "organisation",
    metrics: {
      campaigns: { total: sum(campaigns), byStatus: campaigns },
      content: { total: sum(content), byStatus: content },
      approvals: { total: sum(approvals), byStatus: approvals },
      leads: { total: sum(leads), byStage: leads },
      experiments: { total: sum(experiments), byStatus: experiments },
      aiDraftsGenerated: aiDrafts[0]?.total ?? 0,
    },
    sourceCoverage: {
      operationalDatabase: "available",
      auditEvents: "available",
      externalAnalytics: "not_connected",
      crm: "not_connected",
      emailProvider: "not_connected",
      socialChannels: "not_connected",
      billingAttribution: "not_configured",
    },
    limitations: [
      "Counts use record creation timestamps and approval-request timestamps within the selected period.",
      "Campaign, content, lead and experiment breakdowns show current states of records created in the period, not historical state transitions.",
      "Revenue, CAC, conversion, activation and retention are omitted until trusted source mappings are configured.",
      "Lead names, email addresses and company details are excluded from report snapshots.",
    ],
  };

  const [created] = await db
    .insert(growthReportSnapshots)
    .values({
      orgId,
      title,
      reportType,
      periodStart,
      periodEnd: new Date(periodEndExclusive.getTime() - 1),
      snapshot,
      schemaVersion: 1,
      createdBy: userId,
    })
    .returning({ id: growthReportSnapshots.id });

  if (!created) throw new Error("Report snapshot could not be created");

  await logEvent({
    orgId,
    actorId: userId,
    action: "console.growth.report.snapshot_created",
    resourceType: "growth_report_snapshot",
    resourceId: created.id,
    metadata: {
      reportType,
      periodStart: periodStart.toISOString(),
      periodEnd: periodEnd.toISOString(),
    },
  });

  revalidatePath("/growth");
  revalidatePath("/growth/reports");
}

export async function listGrowthReportSnapshots() {
  const { orgId } = await requireOrg();
  const rows = await db
    .select({
      id: growthReportSnapshots.id,
      title: growthReportSnapshots.title,
      reportType: growthReportSnapshots.reportType,
      periodStart: growthReportSnapshots.periodStart,
      periodEnd: growthReportSnapshots.periodEnd,
      schemaVersion: growthReportSnapshots.schemaVersion,
      createdAt: growthReportSnapshots.createdAt,
      snapshot: growthReportSnapshots.snapshot,
    })
    .from(growthReportSnapshots)
    .where(eq(growthReportSnapshots.orgId, orgId))
    .orderBy(desc(growthReportSnapshots.createdAt))
    .limit(50);

  return rows.map((row) => ({
    ...row,
    periodStart: row.periodStart.toISOString(),
    periodEnd: row.periodEnd.toISOString(),
    createdAt: row.createdAt.toISOString(),
  }));
}
