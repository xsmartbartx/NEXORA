import {
  boolean,
  check,
  foreignKey,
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
    check("growth_report_snapshots_title_chk", sql`length(trim(${table.title})) between 1 and 180`),
    check(
      "growth_report_snapshots_type_chk",
      sql`${table.reportType} in ('weekly_growth', 'monthly_growth', 'custom')`,
    ),
    check("growth_report_snapshots_period_chk", sql`${table.periodEnd} > ${table.periodStart}`),
    check("growth_report_snapshots_schema_version_chk", sql`${table.schemaVersion} > 0`),
  ],
);

export type GrowthReportSnapshot = typeof growthReportSnapshots.$inferSelect;
export type NewGrowthReportSnapshot = typeof growthReportSnapshots.$inferInsert;

/** A recurring report an organisation switched on: one row per type, at most weekly and monthly. */
export const growthReportSchedules = pgTable(
  "growth_report_schedules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    reportType: text("report_type").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    /** Start of the last period reported. Moving it forward claims that period. */
    lastPeriodStart: timestamp("last_period_start", { withTimezone: true }),
    updatedBy: text("updated_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("growth_report_schedules_org_type_idx").on(table.orgId, table.reportType),
    check(
      "growth_report_schedules_type_chk",
      sql`${table.reportType} in ('weekly_growth', 'monthly_growth')`,
    ),
  ],
);

/**
 * Members who asked for scheduled reports by email, each for themselves. No
 * address is stored: it is read from the identity provider when sending, so a
 * member who left the organisation, or changed address, is handled there.
 */
export const growthReportSubscribers = pgTable(
  "growth_report_subscribers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    userId: text("user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [uniqueIndex("growth_report_subscribers_org_user_idx").on(table.orgId, table.userId)],
);

/** One email of one report to one member. `skipped` means the member may no longer receive it. */
export const growthReportDeliveries = pgTable(
  "growth_report_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    reportId: uuid("report_id").notNull(),
    userId: text("user_id").notNull(),
    status: text("status").notNull().default("pending"),
    attemptCount: integer("attempt_count").notNull().default(0),
    availableAt: timestamp("available_at", { withTimezone: true }).notNull().defaultNow(),
    errorCode: text("error_code"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("growth_report_deliveries_report_user_idx").on(table.reportId, table.userId),
    index("growth_report_deliveries_status_available_idx").on(table.status, table.availableAt),
    index("growth_report_deliveries_org_created_idx").on(table.orgId, table.createdAt),
    check(
      "growth_report_deliveries_status_chk",
      sql`${table.status} in ('pending', 'sent', 'failed', 'skipped')`,
    ),
    foreignKey({
      columns: [table.reportId],
      foreignColumns: [growthReportSnapshots.id],
      name: "growth_report_deliveries_report_fk",
    }).onDelete("cascade"),
  ],
);

/** Per-organisation Growth settings. A null retention keeps report snapshots for good. */
export const growthSettings = pgTable(
  "growth_settings",
  {
    orgId: text("org_id").primaryKey(),
    reportRetentionDays: integer("report_retention_days"),
    updatedBy: text("updated_by").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check(
      "growth_settings_report_retention_chk",
      sql`${table.reportRetentionDays} is null or ${table.reportRetentionDays} between 30 and 3650`,
    ),
  ],
);

export type GrowthReportSchedule = typeof growthReportSchedules.$inferSelect;
export type GrowthReportDelivery = typeof growthReportDeliveries.$inferSelect;
