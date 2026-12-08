ALTER TABLE "growth_revenue_reconciliation_checkpoints"
  DROP CONSTRAINT "growth_revenue_reconciliation_checkpoints_cursor_chk";
--> statement-breakpoint
ALTER TABLE "growth_revenue_reconciliation_checkpoints"
  ADD CONSTRAINT "growth_revenue_reconciliation_checkpoints_cursor_chk"
  CHECK ("cursor_after" IS NULL OR length("cursor_after") BETWEEN 1 AND 2048);
--> statement-breakpoint

CREATE TABLE "growth_revenue_reconciliation_source_adjustments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "run_id" uuid NOT NULL,
  "stripe_object_id" text NOT NULL,
  "stripe_invoice_id" text NOT NULL,
  "adjustment_type" text NOT NULL,
  "status" text NOT NULL,
  "amount_minor" integer NOT NULL,
  "currency" text NOT NULL,
  "occurred_at" timestamp with time zone NOT NULL,
  "source_snapshot_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "growth_revenue_reconciliation_source_adjustments_type_chk"
    CHECK ("adjustment_type" IN ('refund', 'credit_note')),
  CONSTRAINT "growth_revenue_reconciliation_source_adjustments_status_chk"
    CHECK ("status" IN ('pending', 'succeeded', 'failed', 'canceled', 'requires_action', 'issued', 'void')),
  CONSTRAINT "growth_revenue_reconciliation_source_adjustments_amount_chk"
    CHECK ("amount_minor" >= 0),
  CONSTRAINT "growth_revenue_reconciliation_source_adjustments_currency_chk"
    CHECK ("currency" ~ '^[a-z]{3}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_revenue_reconciliation_source_adjustments_org_run_object_idx"
  ON "growth_revenue_reconciliation_source_adjustments"
  ("org_id", "run_id", "adjustment_type", "stripe_object_id");
--> statement-breakpoint
CREATE INDEX "growth_revenue_reconciliation_source_adjustments_org_run_invoice_idx"
  ON "growth_revenue_reconciliation_source_adjustments"
  ("org_id", "run_id", "stripe_invoice_id");
--> statement-breakpoint
ALTER TABLE "growth_revenue_reconciliation_source_adjustments"
  ADD CONSTRAINT "growth_revenue_reconciliation_source_adjustments_run_fk"
  FOREIGN KEY ("org_id", "run_id")
  REFERENCES "growth_revenue_reconciliation_runs" ("org_id", "id")
  ON DELETE RESTRICT;
--> statement-breakpoint
CREATE FUNCTION prevent_growth_revenue_reconciliation_source_adjustment_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'growth_revenue_reconciliation_source_adjustments are immutable';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER growth_revenue_reconciliation_source_adjustments_no_update
  BEFORE UPDATE OR DELETE ON "growth_revenue_reconciliation_source_adjustments"
  FOR EACH ROW EXECUTE FUNCTION prevent_growth_revenue_reconciliation_source_adjustment_mutation();
