import { and, eq, isNull, lt, or, sql } from "drizzle-orm";
import {
  db,
  growthReportDeliveries,
  growthReportSchedules,
  growthReportSnapshots,
  growthReportSubscribers,
  growthSettings,
} from "@nexora/database";
import { logEventWithExecutor } from "@nexora/telemetry";
import { isEmailConfigured } from "./mailer";
import { lastCompletePeriod, SCHEDULED_REPORT_TYPES, scheduledReportTitle } from "./periods";
import { queueGrowthEvent } from "./events";
import {
  createReportSnapshot,
  recordReportSnapshotFailure,
  SCHEDULER_ACTOR,
} from "./report-snapshot";
import type { RunSummary } from "./worker";

/** Postgres: another run already claimed the row. */
const isSerializationFailure = (error: unknown): boolean => {
  const { code, cause } = (error ?? {}) as { code?: string; cause?: unknown };
  return code === "40001" || (cause !== undefined && isSerializationFailure(cause));
};

/**
 * Creates the report of the last complete week or month for every schedule that
 * does not have it yet, and queues its emails. Moving `last_period_start`
 * forward, the snapshot, its audit event and the queue commit together, so a
 * crash or a second process can neither lose a report nor make it twice. After
 * a long outage only the latest period is reported, not every missed one.
 */
export async function runDueSchedules(now: Date = new Date()): Promise<RunSummary> {
  const summary: RunSummary = { done: 0, failed: 0 };

  for (const type of SCHEDULED_REPORT_TYPES) {
    const period = lastCompletePeriod(type, now);
    const isDue = and(
      eq(growthReportSchedules.reportType, type),
      eq(growthReportSchedules.enabled, true),
      or(
        isNull(growthReportSchedules.lastPeriodStart),
        lt(growthReportSchedules.lastPeriodStart, period.start),
      ),
    );
    const due = await db
      .select({ id: growthReportSchedules.id, orgId: growthReportSchedules.orgId })
      .from(growthReportSchedules)
      .where(isDue);

    for (const { id, orgId } of due) {
      const startedAt = performance.now();
      try {
        const created = await db.transaction(
          async (tx) => {
            const claimed = await tx
              .update(growthReportSchedules)
              .set({ lastPeriodStart: period.start })
              .where(and(eq(growthReportSchedules.id, id), isDue))
              .returning({ id: growthReportSchedules.id });
            if (claimed.length === 0) return false;

            const report = await createReportSnapshot(tx, {
              orgId,
              actorId: SCHEDULER_ACTOR,
              title: scheduledReportTitle(type, period),
              reportType: type,
              period,
            });
            await queueGrowthEvent(tx, {
              orgId,
              event: "report.created",
              resourceId: report.id,
              actorId: SCHEDULER_ACTOR,
              trigger: "schedule",
            });
            if (isEmailConfigured()) {
              const subscribers = await tx
                .select({ userId: growthReportSubscribers.userId })
                .from(growthReportSubscribers)
                .where(eq(growthReportSubscribers.orgId, orgId));
              if (subscribers.length > 0) {
                await tx
                  .insert(growthReportDeliveries)
                  .values(
                    subscribers.map(({ userId }) => ({ orgId, reportId: report.id, userId })),
                  );
              }
            }
            return true;
          },
          { isolationLevel: "repeatable read" },
        );
        if (created) summary.done += 1;
      } catch (error) {
        if (isSerializationFailure(error)) continue;
        summary.failed += 1;
        console.error(
          `[growth] ${type} report failed`,
          error instanceof Error ? error.message : error,
        );
        await recordReportSnapshotFailure({
          orgId,
          actorId: SCHEDULER_ACTOR,
          reportType: type,
          durationMs: Math.round(performance.now() - startedAt),
          error,
        });
      }
    }
  }
  return summary;
}

/**
 * Deletes report snapshots older than the retention an organisation chose.
 * Snapshots refuse deletion unless the transaction announces a purge (migration 0020).
 */
export async function applyReportRetention(now: Date = new Date()): Promise<number> {
  const settings = await db
    .select({ orgId: growthSettings.orgId, days: growthSettings.reportRetentionDays })
    .from(growthSettings);

  let deleted = 0;
  for (const { orgId, days } of settings) {
    if (days === null) continue;
    const cutoff = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    deleted += await db.transaction(async (tx) => {
      await tx.execute(sql`set local nexora.growth_report_purge = 'on'`);
      const rows = await tx
        .delete(growthReportSnapshots)
        .where(
          and(eq(growthReportSnapshots.orgId, orgId), lt(growthReportSnapshots.createdAt, cutoff)),
        )
        .returning({ id: growthReportSnapshots.id });
      if (rows.length > 0) {
        await logEventWithExecutor(
          {
            orgId,
            actorId: SCHEDULER_ACTOR,
            action: "console.growth.report.retention_applied",
            resourceType: "growth_report_snapshot",
            metadata: { deleted: rows.length, retentionDays: days },
          },
          tx,
        );
      }
      return rows.length;
    });
  }
  return deleted;
}
