import { sql } from "drizzle-orm";
import { db } from "@nexora/database";
import type { StripeBackfillStream } from "./stripe-backfill-core";
import {
  planStripeReconciliationWindows,
  validateStripeReconciliationScheduleInput,
  type StripeReconciliationScheduleInput,
} from "./stripe-reconciliation-run-manager-core";

const STREAMS: StripeBackfillStream[] = ["invoice_paid", "revenue_adjustment"];
const ORG_ID_PATTERN = /^org_[A-Za-z0-9]{1,120}$/;

type ExistingRun = {
  id: string;
  status: "queued" | "running" | "partial" | "completed" | "failed";
  window_start: Date;
  window_end: Date;
};

interface StreamScheduleState {
  stream: StripeBackfillStream;
  lastCreatedAt: Date | null;
}

export interface ScheduleStripeRevenueReconciliationRunsInput
  extends Omit<StripeReconciliationScheduleInput, "nowSeconds"> {
  now?: Date;
}

export interface ScheduleStripeRevenueReconciliationRunsResult {
  organisationsConsidered: number;
  runsCreated: number;
  existingWindows: number;
  overlappingWindows: number;
  invalidOrganisationIds: number;
  windowsPlanned: number;
}

/** Creates the next missing month for each eligible tenant/stream. */
export async function scheduleStripeRevenueReconciliationRuns(
  input: ScheduleStripeRevenueReconciliationRunsInput = {},
): Promise<ScheduleStripeRevenueReconciliationRunsResult> {
  const now = input.now ?? new Date();
  const nowSeconds = Math.floor(now.getTime() / 1000);
  const limits = validateStripeReconciliationScheduleInput({
    nowSeconds,
    lookbackMonths: input.lookbackMonths,
    maxRuns: input.maxRuns,
    organisationLimit: input.organisationLimit,
  });
  const windows = planStripeReconciliationWindows({
    nowSeconds,
    lookbackMonths: limits.lookbackMonths,
  });

  const organisationRows = await db.execute(sql`
    SELECT subscription_org.org_id
    FROM (
      SELECT DISTINCT org_id FROM subscriptions
      WHERE stripe_subscription_id IS NOT NULL
    ) AS subscription_org
    LEFT JOIN growth_revenue_reconciliation_runs run
      ON run.org_id = subscription_org.org_id
    GROUP BY subscription_org.org_id
    ORDER BY MAX(run.created_at) ASC NULLS FIRST, subscription_org.org_id ASC
    LIMIT ${limits.organisationLimit}
  `);
  const orgIds = (organisationRows as unknown as Array<{ org_id: string }>).map((row) => row.org_id);

  const result: ScheduleStripeRevenueReconciliationRunsResult = {
    organisationsConsidered: orgIds.length,
    runsCreated: 0,
    existingWindows: 0,
    overlappingWindows: 0,
    invalidOrganisationIds: 0,
    windowsPlanned: windows.length * orgIds.length * STREAMS.length,
  };

  for (const orgId of orgIds) {
    if (!ORG_ID_PATTERN.test(orgId)) {
      result.invalidOrganisationIds += 1;
      continue;
    }

    const streamRows = await db.execute(sql`
      SELECT stream, MAX(created_at) AS last_created_at
      FROM growth_revenue_reconciliation_runs
      WHERE org_id = ${orgId}
      GROUP BY stream
    `);
    const lastCreatedByStream = new Map<string, Date | null>(
      (streamRows as unknown as Array<{ stream: string; last_created_at: Date | null }>)
        .map((row) => [row.stream, row.last_created_at ? new Date(row.last_created_at) : null]),
    );
    const streamOrder: StreamScheduleState[] = STREAMS.map((stream) => ({
      stream,
      lastCreatedAt: lastCreatedByStream.get(stream) ?? null,
    })).sort((a, b) => {
      if (a.lastCreatedAt === null && b.lastCreatedAt !== null) return -1;
      if (a.lastCreatedAt !== null && b.lastCreatedAt === null) return 1;
      return (a.lastCreatedAt?.getTime() ?? 0) - (b.lastCreatedAt?.getTime() ?? 0) ||
        a.stream.localeCompare(b.stream);
    });

    for (const { stream } of streamOrder) {
      if (result.runsCreated >= limits.maxRuns) return result;

      const runRows = await db.execute(sql`
        SELECT id, status, window_start, window_end
        FROM growth_revenue_reconciliation_runs
        WHERE org_id = ${orgId} AND stream = ${stream}
        ORDER BY window_start ASC
      `);
      const existingRuns = runRows as unknown as ExistingRun[];
      let candidate: (typeof windows)[number] | null = null;
      let blocked = false;

      for (const window of windows) {
        const start = new Date(window.startSeconds * 1000);
        const end = new Date(window.endSeconds * 1000);
        const exact = existingRuns.find((run) =>
          new Date(run.window_start).getTime() === start.getTime() &&
          new Date(run.window_end).getTime() === end.getTime()
        );
        if (exact) {
          if (exact.status === "completed") {
            result.existingWindows += 1;
            continue;
          }
          blocked = true;
          result.existingWindows += 1;
          break;
        }
        const overlap = existingRuns.some((run) =>
          new Date(run.window_start).getTime() < end.getTime() &&
          new Date(run.window_end).getTime() > start.getTime()
        );
        if (overlap) {
          blocked = true;
          result.overlappingWindows += 1;
          break;
        }
        candidate = window;
        break;
      }
      if (blocked || !candidate) continue;

      const created = await db.transaction(async (tx) => {
        await tx.execute(sql`
          SELECT pg_advisory_xact_lock(hashtextextended(${orgId + ":" + stream}, 0))
        `);
        const start = new Date(candidate!.startSeconds * 1000);
        const end = new Date(candidate!.endSeconds * 1000);
        const currentRows = await tx.execute(sql`
          SELECT id
          FROM growth_revenue_reconciliation_runs
          WHERE org_id = ${orgId} AND stream = ${stream}
            AND window_start = ${start} AND window_end = ${end}
          LIMIT 1
        `);
        if ((currentRows as unknown as Array<{ id: string }>).length > 0) return false;

        const overlapRows = await tx.execute(sql`
          SELECT id
          FROM growth_revenue_reconciliation_runs
          WHERE org_id = ${orgId} AND stream = ${stream}
            AND window_start < ${end} AND window_end > ${start}
          LIMIT 1
        `);
        if ((overlapRows as unknown as Array<{ id: string }>).length > 0) return false;

        const insertedRows = await tx.execute(sql`
          INSERT INTO growth_revenue_reconciliation_runs
            (org_id, source, stream, window_start, window_end, status, created_at, updated_at)
          VALUES (${orgId}, 'stripe', ${stream}, ${start}, ${end}, 'queued', now(), now())
          RETURNING id
        `);
        const runId = (insertedRows as unknown as Array<{ id: string }>)[0]?.id;
        if (!runId) throw new Error("reconciliation_run_insert_failed");
        await tx.execute(sql`
          INSERT INTO growth_revenue_reconciliation_checkpoints
            (org_id, run_id, stream, cursor_after, pages_scanned, records_scanned, pagination_complete, updated_at)
          VALUES (${orgId}, ${runId}, ${stream}, NULL, 0, 0, false, now())
        `);
        return true;
      });

      if (created) result.runsCreated += 1;
      else result.existingWindows += 1;
    }
  }

  return result;
}
