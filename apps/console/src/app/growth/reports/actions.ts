"use server";

import { and, count, eq, gte, lt, sql } from "drizzle-orm";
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

function parseDate(value: FormDataEntryValue | null, label: string): Date {
  const raw = String(value ?? "").trim();
  const date = new Date(raw);
  if (!raw || Number.isNaN(date.getTime())) {
    throw new Error(`${label} must be a valid date`);
  }
  return date;
}

function safeCount(value: number | undefined): number {
  return Number.isFinite(value) ? Number(value) : 0;
}

/**
 * Build a point-in-time operational report from organisation-owned records.
 * Revenue, CAC, conversion and retention are intentionally excluded until
 * trusted billing and product-analytics mappings are available.
 */
export async function createGrowthReportFromForm(formData: FormData): Promise<void> {
  const { orgId, userId } = await requireOrg();
  const title = String(formData.get("title") ?? "").trim();
  const reportType = String(formData.get("reportType") ?? "custom");
  const periodStart = parseDate(formData.get("periodStart"), "Start date");
  const periodEnd = parseDate(formData.get("periodEnd"), "End date");
  const periodEndExclusive = new Date(periodEnd.getTime() + 24 * 60 * 60 * 1000);

  if (!title || title.length > 180) throw new Error("Report title must contain 1–180 characters");
  if (!(REPORT_TYPES as readonly string[]).includes(reportType)) {
    throw new Error("Unsupported report type");
  }
  if (periodEnd < periodStart) throw new Error("End date must be on or after the start date");
  if (periodEndExclusive.getTime() - periodStart.getTime() > 366 * 24 * 60 * 60 * 1000) {
    throw new Error("Report period cannot exceed 366 days");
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

  const snapshot = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    period: { start: periodStart.toISOString(), end: periodEnd.toISOString() },
    scope: "organisation",
    metrics: {
      campaigns: {
        total: campaigns.reduce((sum, row) => sum + row.total, 0),
        byStatus: campaigns,
      },
      content: {
        total: content.reduce((sum, row) => sum + row.total, 0),
        byStatus: content,
      },
      approvals: {
        total: approvals.reduce((sum, row) => sum + row.total, 0),
        byStatus: approvals,
      },
      leads: {
        total: leads.reduce((sum, row) => sum + row.total, 0),
        byStage: leads,
      },
      experiments: {
        total: experiments.reduce((sum, row) => sum + row.total, 0),
        byStatus: experiments,
      },
      aiDraftsGenerated: safeCount(aiDrafts[0]?.total),
    },
    limitations: [
      "Counts include records created or approval requests submitted within the selected period.",
      "Campaign and content status counts are current statuses of records created in the period, not historical status transitions.",
      "Revenue, CAC, conversion, activation and retention are omitted because verified source mappings are not yet configured.",
      "Lead contact details are excluded from report snapshots.",
    ],
  };

  const [created] = await db
    .insert(growthReportSnapshots)
    .values({
      orgId,
      title,
      reportType,
      periodStart,
      periodEnd,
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
    .orderBy(sql`${growthReportSnapshots.createdAt} desc`)
    .limit(50);

  return rows.map((row) => ({
    ...row,
    periodStart: row.periodStart.toISOString(),
    periodEnd: row.periodEnd.toISOString(),
    createdAt: row.createdAt.toISOString(),
  }));
}
