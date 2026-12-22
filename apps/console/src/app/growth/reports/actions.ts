"use server";

import { desc, eq } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import { db, growthReportSnapshots } from "@nexora/database";
import { revalidatePath } from "next/cache";
import { queueGrowthEvent } from "@/lib/growth/events";
import { createReportSnapshot, recordReportSnapshotFailure } from "@/lib/growth/report-snapshot";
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
  const { title, reportType, periodStart, periodEndExclusive } = reportWindow;

  const startedAt = performance.now();
  try {
    await db.transaction(
      async (tx) => {
        const report = await createReportSnapshot(tx, {
          orgId,
          actorId: userId,
          title,
          reportType,
          period: { start: periodStart, endExclusive: periodEndExclusive },
        });
        await queueGrowthEvent(tx, {
          orgId,
          event: "report.created",
          resourceId: report.id,
          actorId: userId,
          trigger: "manual",
        });
      },
      // One consistent read so the immutable snapshot never mixes committed states.
      { isolationLevel: "repeatable read" },
    );
  } catch (error) {
    await recordReportSnapshotFailure({
      orgId,
      actorId: userId,
      reportType,
      durationMs: Math.round(performance.now() - startedAt),
      error,
    });
    throw error;
  }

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
