CREATE TABLE "growth_revenue_refund_status_events" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "stripe_event_id" text NOT NULL,
  "stripe_object_id" text NOT NULL,
  "stripe_invoice_id" text NOT NULL,
  "status" text NOT NULL,
  "amount_minor" integer NOT NULL,
  "currency" text NOT NULL,
  "occurred_at" timestamp with time zone NOT NULL,
  "received_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "growth_revenue_refund_status_events_status_chk" CHECK ("status" in ('pending', 'succeeded')),
  CONSTRAINT "growth_revenue_refund_status_events_amount_chk" CHECK ("amount_minor" >= 0),
  CONSTRAINT "growth_revenue_refund_status_events_currency_chk" CHECK ("currency" ~ '^[a-z]{3}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_revenue_refund_status_events_event_idx"
  ON "growth_revenue_refund_status_events" USING btree ("org_id", "stripe_event_id");
--> statement-breakpoint
CREATE INDEX "growth_revenue_refund_status_events_object_time_idx"
  ON "growth_revenue_refund_status_events" USING btree ("org_id", "stripe_object_id", "occurred_at");
--> statement-breakpoint
CREATE INDEX "growth_revenue_refund_status_events_org_time_idx"
  ON "growth_revenue_refund_status_events" USING btree ("org_id", "occurred_at");
--> statement-breakpoint
CREATE FUNCTION prevent_growth_revenue_refund_status_event_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'growth_revenue_refund_status_events are append-only';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER growth_revenue_refund_status_events_no_update
  BEFORE UPDATE ON "growth_revenue_refund_status_events"
  FOR EACH ROW EXECUTE FUNCTION prevent_growth_revenue_refund_status_event_mutation();
--> statement-breakpoint
CREATE TRIGGER growth_revenue_refund_status_events_no_delete
  BEFORE DELETE ON "growth_revenue_refund_status_events"
  FOR EACH ROW EXECUTE FUNCTION prevent_growth_revenue_refund_status_event_mutation();
