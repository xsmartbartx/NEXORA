import { check, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/** Per-organisation Stripe ingestion progress. Watermarks are written by trusted ingestion only. */
export const growthRevenueIngestionWatermarks = pgTable(
  "growth_revenue_ingestion_watermarks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    source: text("source").notNull().default("stripe"),
    stream: text("stream").notNull(),
    status: text("status").notNull().default("unknown"),
    coveredThrough: timestamp("covered_through", { withTimezone: true }),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    lastFailureAt: timestamp("last_failure_at", { withTimezone: true }),
    consecutiveFailures: integer("consecutive_failures").notNull().default(0),
    lastErrorCode: text("last_error_code"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("growth_revenue_watermarks_org_source_stream_idx").on(
      table.orgId,
      table.source,
      table.stream,
    ),
    index("growth_revenue_watermarks_org_status_idx").on(
      table.orgId,
      table.status,
      table.updatedAt,
    ),
    check("growth_revenue_watermarks_source_chk", sql`${table.source} in ('stripe')`),
    check(
      "growth_revenue_watermarks_stream_chk",
      sql`${table.stream} in ('invoice_paid', 'revenue_adjustment')`,
    ),
    check(
      "growth_revenue_watermarks_status_chk",
      sql`${table.status} in ('healthy', 'delayed', 'degraded', 'unknown')`,
    ),
    check("growth_revenue_watermarks_failures_chk", sql`${table.consecutiveFailures} >= 0`),
    check(
      "growth_revenue_watermarks_error_code_chk",
      sql`${table.lastErrorCode} is null or ${table.lastErrorCode} ~ '^[a-z0-9_:-]{1,80}$'`,
    ),
  ],
);

export const growthRevenueIntegrityExceptions = pgTable(
  "growth_revenue_integrity_exceptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    source: text("source").notNull().default("stripe"),
    exceptionKey: text("exception_key").notNull(),
    exceptionType: text("exception_type").notNull(),
    severity: text("severity").notNull().default("warning"),
    status: text("status").notNull().default("open"),
    referenceId: text("reference_id"),
    detailCode: text("detail_code"),
    occurrences: integer("occurrences").notNull().default(1),
    firstSeenAt: timestamp("first_seen_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("growth_revenue_integrity_org_key_idx").on(table.orgId, table.exceptionKey),
    index("growth_revenue_integrity_org_status_severity_idx").on(
      table.orgId,
      table.status,
      table.severity,
      table.lastSeenAt,
    ),
    index("growth_revenue_integrity_org_type_idx").on(
      table.orgId,
      table.exceptionType,
      table.lastSeenAt,
    ),
    check("growth_revenue_integrity_source_chk", sql`${table.source} in ('stripe')`),
    check(
      "growth_revenue_integrity_key_chk",
      sql`${table.exceptionKey} ~ '^[a-f0-9]{64}$'`,
    ),
    check(
      "growth_revenue_integrity_type_chk",
      sql`${table.exceptionType} in ('duplicate_event', 'unmatched_adjustment', 'currency_mismatch', 'invalid_amount', 'ingestion_gap', 'stale_source')`,
    ),
    check(
      "growth_revenue_integrity_severity_chk",
      sql`${table.severity} in ('info', 'warning', 'critical')`,
    ),
    check(
      "growth_revenue_integrity_status_chk",
      sql`${table.status} in ('open', 'acknowledged', 'resolved')`,
    ),
    check("growth_revenue_integrity_occurrences_chk", sql`${table.occurrences} > 0`),
    check(
      "growth_revenue_integrity_detail_chk",
      sql`${table.detailCode} is null or ${table.detailCode} ~ '^[a-z0-9_:-]{1,80}$'`,
    ),
    check(
      "growth_revenue_integrity_resolution_chk",
      sql`(${table.status} = 'resolved') = (${table.resolvedAt} is not null)`,
    ),
  ],
);

export type GrowthRevenueIngestionWatermark = typeof growthRevenueIngestionWatermarks.$inferSelect;
export type NewGrowthRevenueIngestionWatermark = typeof growthRevenueIngestionWatermarks.$inferInsert;
export type GrowthRevenueIntegrityException = typeof growthRevenueIntegrityExceptions.$inferSelect;
export type NewGrowthRevenueIntegrityException = typeof growthRevenueIntegrityExceptions.$inferInsert;
