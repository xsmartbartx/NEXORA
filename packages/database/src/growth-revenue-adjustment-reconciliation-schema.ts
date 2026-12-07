import { check, foreignKey, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { growthRevenueReconciliationRuns } from "./schema";

/** Immutable Stripe refund and credit-note facts staged per reconciliation run. */
export const growthRevenueReconciliationSourceAdjustments = pgTable(
  "growth_revenue_reconciliation_source_adjustments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    orgId: text("org_id").notNull(),
    runId: uuid("run_id").notNull(),
    stripeObjectId: text("stripe_object_id").notNull(),
    stripeInvoiceId: text("stripe_invoice_id").notNull(),
    adjustmentType: text("adjustment_type").notNull(),
    status: text("status").notNull(),
    amountMinor: integer("amount_minor").notNull(),
    currency: text("currency").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    sourceSnapshotAt: timestamp("source_snapshot_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("growth_revenue_reconciliation_source_adjustments_org_run_object_idx")
      .on(table.orgId, table.runId, table.adjustmentType, table.stripeObjectId),
    index("growth_revenue_reconciliation_source_adjustments_org_run_invoice_idx")
      .on(table.orgId, table.runId, table.stripeInvoiceId),
    check("growth_revenue_reconciliation_source_adjustments_type_chk",
      sql`${table.adjustmentType} in ('refund', 'credit_note')`),
    check("growth_revenue_reconciliation_source_adjustments_status_chk",
      sql`${table.status} in ('pending', 'succeeded', 'failed', 'canceled', 'requires_action', 'issued', 'void')`),
    check("growth_revenue_reconciliation_source_adjustments_amount_chk", sql`${table.amountMinor} >= 0`),
    check("growth_revenue_reconciliation_source_adjustments_currency_chk", sql`${table.currency} ~ '^[a-z]{3}$'`),
    foreignKey({
      columns: [table.orgId, table.runId],
      foreignColumns: [growthRevenueReconciliationRuns.orgId, growthRevenueReconciliationRuns.id],
      name: "growth_revenue_reconciliation_source_adjustments_run_fk",
    }).onDelete("restrict"),
  ],
);

export type GrowthRevenueReconciliationSourceAdjustment =
  typeof growthRevenueReconciliationSourceAdjustments.$inferSelect;
export type NewGrowthRevenueReconciliationSourceAdjustment =
  typeof growthRevenueReconciliationSourceAdjustments.$inferInsert;
