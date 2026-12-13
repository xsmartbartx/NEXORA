CREATE TABLE "growth_revenue_adjustments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "stripe_event_id" text NOT NULL,
  "stripe_object_id" text NOT NULL,
  "stripe_invoice_id" text NOT NULL,
  "adjustment_type" text NOT NULL,
  "status" text NOT NULL,
  "amount_minor" integer NOT NULL,
  "currency" text NOT NULL,
  "occurred_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "growth_revenue_adjustments_type_chk" CHECK ("growth_revenue_adjustments"."adjustment_type" in ('refund', 'credit_note', 'dispute')),
  CONSTRAINT "growth_revenue_adjustments_status_chk" CHECK ("growth_revenue_adjustments"."status" in ('succeeded', 'pending', 'won', 'lost', 'closed', 'issued', 'void')),
  CONSTRAINT "growth_revenue_adjustments_amount_chk" CHECK ("growth_revenue_adjustments"."amount_minor" >= 0),
  CONSTRAINT "growth_revenue_adjustments_currency_chk" CHECK ("growth_revenue_adjustments"."currency" ~ '^[a-z]{3}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_revenue_adjustments_event_idx" ON "growth_revenue_adjustments" USING btree ("stripe_event_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_revenue_adjustments_refund_object_idx" ON "growth_revenue_adjustments" USING btree ("stripe_object_id") WHERE "adjustment_type" = 'refund';
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_revenue_adjustments_object_type_idx" ON "growth_revenue_adjustments" USING btree ("stripe_object_id", "adjustment_type", "stripe_event_id");
--> statement-breakpoint
CREATE INDEX "growth_revenue_adjustments_org_occurred_idx" ON "growth_revenue_adjustments" USING btree ("org_id", "occurred_at");
--> statement-breakpoint
CREATE INDEX "growth_revenue_adjustments_org_invoice_idx" ON "growth_revenue_adjustments" USING btree ("org_id", "stripe_invoice_id");
--> statement-breakpoint
CREATE FUNCTION prevent_growth_revenue_adjustment_update() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'growth_revenue_adjustments is append-only';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER growth_revenue_adjustments_no_update
  BEFORE UPDATE ON growth_revenue_adjustments
  FOR EACH ROW EXECUTE FUNCTION prevent_growth_revenue_adjustment_update();
