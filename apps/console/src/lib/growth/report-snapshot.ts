import { and, count, eq, gte, lt } from "drizzle-orm";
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
import { logEvent, logEventWithExecutor } from "@nexora/telemetry";
import type { ReportPeriod } from "./periods";

export type GrowthTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface GrowthReportInput {
  orgId: string;
  /** The member who asked for the report, or `SCHEDULER_ACTOR`. */
  actorId: string;
  title: string;
  reportType: string;
  period: ReportPeriod;
}

/** Actor recorded for work no person started. */
export const SCHEDULER_ACTOR = "system:growth-scheduler";

/**
 * Audit actions of report generation. Monitoring counts them, with the `durationMs` in their
 * metadata (infrastructure/docker/monitoring/postgres-exporter-queries.yaml), so a rename here
 * must be made there too; monitoring.test.ts checks that both sides agree.
 */
export const REPORT_SNAPSHOT_CREATED_ACTION = "console.growth.report.snapshot_created";
export const REPORT_SNAPSHOT_FAILED_ACTION = "console.growth.report.snapshot_failed";

/**
 * Counts one organisation's Growth activity in a period and stores it as an
 * immutable snapshot, with its audit event. Run it in a `repeatable read`
 * transaction so the counts all describe the same moment. The snapshot leaves
 * out contact fields and does not infer revenue, CAC, conversion or retention.
 */
export async function createReportSnapshot(
  tx: GrowthTransaction,
  { orgId, actorId, title, reportType, period }: GrowthReportInput,
): Promise<{ id: string }> {
  const startedAt = performance.now();
  const { start, endExclusive } = period;
  const periodEnd = new Date(endExclusive.getTime() - 1);

  const [campaigns, content, approvals, leads, experiments, aiDrafts] = await Promise.all([
    tx
      .select({ status: growthCampaigns.status, total: count() })
      .from(growthCampaigns)
      .where(
        and(
          eq(growthCampaigns.orgId, orgId),
          gte(growthCampaigns.createdAt, start),
          lt(growthCampaigns.createdAt, endExclusive),
        ),
      )
      .groupBy(growthCampaigns.status),
    tx
      .select({ status: growthContentItems.status, total: count() })
      .from(growthContentItems)
      .where(
        and(
          eq(growthContentItems.orgId, orgId),
          gte(growthContentItems.createdAt, start),
          lt(growthContentItems.createdAt, endExclusive),
        ),
      )
      .groupBy(growthContentItems.status),
    tx
      .select({ status: growthApprovals.status, total: count() })
      .from(growthApprovals)
      .where(
        and(
          eq(growthApprovals.orgId, orgId),
          gte(growthApprovals.requestedAt, start),
          lt(growthApprovals.requestedAt, endExclusive),
        ),
      )
      .groupBy(growthApprovals.status),
    tx
      .select({ stage: growthLeads.stage, total: count() })
      .from(growthLeads)
      .where(
        and(
          eq(growthLeads.orgId, orgId),
          gte(growthLeads.createdAt, start),
          lt(growthLeads.createdAt, endExclusive),
        ),
      )
      .groupBy(growthLeads.stage),
    tx
      .select({ status: growthExperiments.status, total: count() })
      .from(growthExperiments)
      .where(
        and(
          eq(growthExperiments.orgId, orgId),
          gte(growthExperiments.createdAt, start),
          lt(growthExperiments.createdAt, endExclusive),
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
          gte(auditEvents.createdAt, start),
          lt(auditEvents.createdAt, endExclusive),
        ),
      ),
  ]);

  const sum = (rows: { total: number }[]) => rows.reduce((value, row) => value + row.total, 0);
  const snapshot = {
    schemaVersion: 2,
    generatedAt: new Date().toISOString(),
    period: {
      start: start.toISOString(),
      end: periodEnd.toISOString(),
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

  const [report] = await tx
    .insert(growthReportSnapshots)
    .values({
      orgId,
      title,
      reportType,
      periodStart: start,
      periodEnd,
      snapshot,
      schemaVersion: 2,
      createdBy: actorId,
    })
    .returning({ id: growthReportSnapshots.id });
  if (!report) throw new Error("Report snapshot could not be created");

  await logEventWithExecutor(
    {
      orgId,
      actorId,
      action: REPORT_SNAPSHOT_CREATED_ACTION,
      resourceType: "growth_report_snapshot",
      resourceId: report.id,
      metadata: {
        reportType,
        periodStart: start.toISOString(),
        periodEnd: periodEnd.toISOString(),
        // Counting and storing, for the slow-report alert. Excludes the commit.
        durationMs: Math.round(performance.now() - startedAt),
      },
    },
    tx,
  );
  return report;
}

export interface ReportSnapshotFailure {
  orgId: string;
  actorId: string;
  reportType: string;
  durationMs: number;
  error: unknown;
}

/**
 * Records a report that could not be created, for the failing-report alert. Call it after the
 * transaction has rolled back (an event written inside it would roll back too). Best effort:
 * when the database itself is the failure this write fails as well, and the caller's own error
 * handling stays the only trace. Only the error's class is stored, never its message.
 */
export async function recordReportSnapshotFailure({
  orgId,
  actorId,
  reportType,
  durationMs,
  error,
}: ReportSnapshotFailure): Promise<void> {
  await logEvent({
    orgId,
    actorId,
    action: REPORT_SNAPSHOT_FAILED_ACTION,
    resourceType: "growth_report_snapshot",
    outcome: "failure",
    metadata: {
      reportType,
      durationMs,
      errorName: error instanceof Error ? error.name : typeof error,
    },
  }).catch(() => undefined);
}
