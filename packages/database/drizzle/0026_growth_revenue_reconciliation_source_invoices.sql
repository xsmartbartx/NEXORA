CREATE TABLE "growth_revenue_reconciliation_source_invoices" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "run_id" uuid NOT NULL,
  "stripe_invoice_id" text NOT NULL,
  "stripe_subscription_id" text NOT NULL,
  "amount_paid_minor" integer NOT NULL,
  "currency" text NOT NULL,
  "billing_reason" text,
  "invoice_created_at" timestamp with time zone NOT NULL,
  "paid_at" timestamp with time zone NOT NULL,
  "source_snapshot_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "growth_revenue_reconciliation_source_invoices_amount_chk" CHECK ("amount_paid_minor" >= 0),
  CONSTRAINT "growth_revenue_reconciliation_source_invoices_currency_chk" CHECK ("currency" ~ '^[a-z]{3}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_revenue_reconciliation_source_invoices_org_run_invoice_idx"
  ON "growth_revenue_reconciliation_source_invoices" ("org_id", "run_id", "stripe_invoice_id");
--> statement-breakpoint
CREATE INDEX "growth_revenue_reconciliation_source_invoices_org_run_created_idx"
  ON "growth_revenue_reconciliation_source_invoices" ("org_id", "run_id", "invoice_created_at");
--> statement-breakpoint
ALTER TABLE "growth_revenue_reconciliation_source_invoices"
  ADD CONSTRAINT "growth_revenue_reconciliation_source_invoices_run_fk"
  FOREIGN KEY ("org_id", "run_id")
  REFERENCES "growth_revenue_reconciliation_runs" ("org_id", "id")
  ON DELETE RESTRICT;
--> statement-breakpoint
CREATE FUNCTION prevent_growth_revenue_reconciliation_source_invoice_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'growth_revenue_reconciliation_source_invoices are immutable';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER growth_revenue_reconciliation_source_invoices_no_update
  BEFORE UPDATE OR DELETE ON "growth_revenue_reconciliation_source_invoices"
  FOR EACH ROW EXECUTE FUNCTION prevent_growth_revenue_reconciliation_source_invoice_mutation();
