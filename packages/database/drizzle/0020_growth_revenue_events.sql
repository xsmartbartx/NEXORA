CREATE TABLE "growth_revenue_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "stripe_event_id" text NOT NULL,
  "stripe_invoice_id" text NOT NULL,
  "stripe_subscription_id" text NOT NULL,
  "stripe_customer_id" text NOT NULL,
  "amount_paid_minor" integer NOT NULL,
  "currency" text NOT NULL,
  "billing_reason" text,
  "invoice_created_at" timestamp with time zone NOT NULL,
  "paid_at" timestamp with time zone NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "growth_revenue_events_amount_chk" CHECK ("growth_revenue_events"."amount_paid_minor" >= 0),
  CONSTRAINT "growth_revenue_events_currency_chk" CHECK ("growth_revenue_events"."currency" ~ '^[a-z]{3}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_revenue_events_stripe_event_idx" ON "growth_revenue_events" USING btree ("stripe_event_id");
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_revenue_events_stripe_invoice_idx" ON "growth_revenue_events" USING btree ("stripe_invoice_id");
--> statement-breakpoint
CREATE INDEX "growth_revenue_events_org_paid_idx" ON "growth_revenue_events" USING btree ("org_id", "paid_at");
--> statement-breakpoint
CREATE INDEX "growth_revenue_events_org_currency_paid_idx" ON "growth_revenue_events" USING btree ("org_id", "currency", "paid_at");
--> statement-breakpoint
CREATE FUNCTION prevent_growth_revenue_event_update() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'growth_revenue_events is append-only';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER growth_revenue_events_no_update
  BEFORE UPDATE ON growth_revenue_events
  FOR EACH ROW EXECUTE FUNCTION prevent_growth_revenue_event_update();
