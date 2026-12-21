import { and, count, desc, eq, gte, sql } from "drizzle-orm";
import { auditEvents, db, type AuditEvent } from "@nexora/database";

export interface LogEventInput {
  orgId: string;
  actorId: string;
  /** `<domain>.<object>.<action>` per Appendix A, e.g. "sentinel.scan.completed". */
  action: string;
  resourceType?: string;
  resourceId?: string;
  outcome?: "success" | "failure";
  metadata?: Record<string, unknown>;
}

/** C-EVENT: the one path products use to report usage and audit events to Core (§4.2). */
export async function logEvent(input: LogEventInput): Promise<void> {
  await logEventWithExecutor(input, db);
}

/**
 * Write an audit event through the caller's database executor. Passing a
 * transaction keeps the domain mutation and its audit record atomic.
 */
export async function logEventWithExecutor(
  input: LogEventInput,
  executor: Pick<typeof db, "insert">,
): Promise<void> {
  await executor.insert(auditEvents).values({
    orgId: input.orgId,
    actorId: input.actorId,
    action: input.action,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    outcome: input.outcome ?? "success",
    metadata: input.metadata,
  });
}

/**
 * Org-scoped read, for Console's Usage view. Scoped by `orgId` at the query
 * itself — not filtered client-side after a broader fetch — per §12.3's
 * tenant-isolation rule.
 */
export async function listOrgEvents(orgId: string, limit = 50): Promise<AuditEvent[]> {
  return db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.orgId, orgId))
    .orderBy(desc(auditEvents.createdAt))
    .limit(limit);
}

/**
 * Powers Entitlements' metered limits (packages/entitlements): how many
 * times has this org logged `action` since `since`. Org-scoped at the
 * query itself, same isolation guarantee as `listOrgEvents`.
 */
export async function countOrgEvents(orgId: string, action: string, since: Date): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.orgId, orgId),
        eq(auditEvents.action, action),
        gte(auditEvents.createdAt, since),
      ),
    );
  return row?.value ?? 0;
}

/** The start of the current calendar month, UTC — the metering window until a subscription's own billing-period dates are wired through. */
export function startOfCurrentBillingPeriod(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export interface DailyEventCount {
  /** ISO calendar date, "YYYY-MM-DD", UTC. */
  day: string;
  count: number;
}

/**
 * Powers Console's per-product analytics (§14.3 Phase 6). Grouped in the
 * database, not fetched-then-reduced in the app, so it scales the same way
 * `countOrgEvents` does. Returns one row per day that had at least one
 * matching event — the caller fills in zero-count days, since that's a
 * pure function of the date range and doesn't need a database round trip.
 */
export async function countOrgEventsByDay(
  orgId: string,
  action: string,
  since: Date,
): Promise<DailyEventCount[]> {
  // `created_at` is timestamptz: bucket by the UTC day explicitly, so the
  // result does not depend on the database session's TimeZone setting and
  // lines up with the UTC days Console's zero-filled series expects.
  const dayBucket = sql`date_trunc('day', ${auditEvents.createdAt} AT TIME ZONE 'UTC')`;
  const rows = await db
    .select({ day: sql<string>`to_char(${dayBucket}, 'YYYY-MM-DD')`, value: count() })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.orgId, orgId),
        eq(auditEvents.action, action),
        gte(auditEvents.createdAt, since),
      ),
    )
    .groupBy(dayBucket)
    .orderBy(dayBucket);
  return rows.map((row) => ({ day: row.day, count: row.value }));
}

export {
  ingestNeurawallEvents,
  MAX_BODY_BYTES,
  MAX_EVENTS_PER_REQUEST,
  parseNeurawallEvents,
} from "./neurawall-events";
export type { IngestResult, NeurawallEvent, ParseResult } from "./neurawall-events";
