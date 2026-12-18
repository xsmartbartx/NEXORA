import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

/**
 * Immutable, organisation-scoped point-in-time Growth reports.
 * Payloads contain aggregate metrics only; lead/contact PII is excluded.
 */
export const growthReportSnapshots = pgTable(
  "growth_report_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    title: text("title").notNull(),
    reportType: text("report_type").notNull(),
    periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
    periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
    snapshot: jsonb("snapshot").notNull(),
    schemaVersion: integer("schema_version").notNull().default(1),
    createdBy: text("created_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("growth_report_snapshots_org_id_idx").on(table.orgId, table.id),
    index("growth_report_snapshots_org_created_idx").on(table.orgId, table.createdAt),
    index("growth_report_snapshots_org_type_period_idx").on(
      table.orgId,
      table.reportType,
      table.periodStart,
      table.periodEnd,
    ),
    check(
      "growth_report_snapshots_title_chk",
      sql`length(trim(${table.title})) between 1 and 180`,
    ),
    check(
      "growth_report_snapshots_type_chk",
      sql`${table.reportType} in ('weekly_growth', 'monthly_growth', 'custom')`,
    ),
    check(
      "growth_report_snapshots_period_chk",
      sql`${table.periodEnd} > ${table.periodStart}`,
    ),
    check("growth_report_snapshots_schema_version_chk", sql`${table.schemaVersion} > 0`),
  ],
);

export type GrowthReportSnapshot = typeof growthReportSnapshots.$inferSelect;
export type NewGrowthReportSnapshot = typeof growthReportSnapshots.$inferInsert;
