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
import { logEventWithExecutor } from "@nexora/telemetry";
import { revalidatePath } from "next/cache";
import {
  parseReportWindow,
  ReportValidationError,
  type ReportFormState,
  type ReportWindow,
} from "./report-window";

/**
 * Create a reproducible operational snapshot. It intentionally excludes
 * contact fields and does not infer revenue, CAC, conversion or retention.
 * Validation failures are returned to the form; other errors propagate.
 */
export async function createGrowthReportAction(
  _previous: ReportFormState,
  formData: FormData,
): Promise<ReportFormState> {
  const { orgId, userId } = await requireOrg();
  const field = (name: string, fallback = "") => {
    const value = formData.get(name);
    return typeof value === "string" ? value : fallback;
  };
  const values = {
    title: field("title"),
    reportType: field("reportType", "custom"),
    periodStart: field("periodStart"),
    periodEnd: field("periodEnd"),
  };
  let reportWindow: ReportWindow;
  try {
    reportWindow = parseReportWindow(values);
  } catch (error) {
    if (error instanceof ReportValidationError) return { error: error.message, values };
    throw error;
  }
  const { title, reportType, periodStart, periodEndExclusive, periodEndInclusive } = reportWindow;

  const [campaigns, content, approvals, leads, experiments, aiDrafts] = await db.transaction(
    async (tx) =>
      Promise.all([
        tx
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
        tx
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
        tx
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
        tx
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
        tx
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
        tx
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
      ]),
    // One consistent read so the immutable snapshot never mixes committed states.
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );

  const sum = (rows: { total: number }[]) => rows.reduce((value, row) => value + row.total, 0);
  const snapshot = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    period: {
      start: periodStart.toISOString(),
      end: periodEndInclusive.toISOString(),
      timezone: "UTC",
    },
    scope: "organisation",
    metrics: {
      campaigns: { total: sum(campaigns), byStatus: campaigns },
      content: { total: sum(content), byStatus: content },
      approvals: { total: sum(approvals), byStatus: approvals },
      leads: { total: sum(leads), byStage: leads },
      experiments: { total: sum(experiments), byStatus: experiments },
      aiDraftGenerationEventsRecorded: aiDrafts[0]?.total ?? 0,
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
      "AI draft generation events are counted from audit records, not inferred from content rows.",
      "Drafts created before content creation and its audit event became atomic may be undercounted.",
    ],
  };

  const created = await db.transaction(async (tx) => {
    const [report] = await tx
      .insert(growthReportSnapshots)
      .values({
        orgId,
        title,
        reportType,
        periodStart,
        periodEnd: periodEndInclusive,
        snapshot,
        schemaVersion: 1,
        createdBy: userId,
      })
      .returning({ id: growthReportSnapshots.id });

    if (!report) throw new Error("Report snapshot could not be created");

    await logEventWithExecutor(
      {
        orgId,
        actorId: userId,
        action: "console.growth.report.snapshot_created",
        resourceType: "growth_report_snapshot",
        resourceId: report.id,
        metadata: {
          reportType,
          periodStart: periodStart.toISOString(),
          periodEnd: periodEndInclusive.toISOString(),
        },
      },
      tx,
    );

    return report;
  });

  revalidatePath("/growth");
  revalidatePath("/growth/reports");
  return { error: null };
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
