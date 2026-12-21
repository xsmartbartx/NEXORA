CREATE TABLE "growth_report_schedules" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "report_type" text NOT NULL,
  "enabled" boolean DEFAULT true NOT NULL,
  "last_period_start" timestamp with time zone,
  "updated_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "growth_report_schedules_type_chk"
    CHECK ("report_type" in ('weekly_growth', 'monthly_growth'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_report_schedules_org_type_idx"
  ON "growth_report_schedules" USING btree ("org_id", "report_type");
--> statement-breakpoint
CREATE TABLE "growth_report_subscribers" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "user_id" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_report_subscribers_org_user_idx"
  ON "growth_report_subscribers" USING btree ("org_id", "user_id");
--> statement-breakpoint
CREATE TABLE "growth_report_deliveries" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "report_id" uuid NOT NULL,
  "user_id" text NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "attempt_count" integer DEFAULT 0 NOT NULL,
  "available_at" timestamp with time zone DEFAULT now() NOT NULL,
  "error_code" text,
  "sent_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "growth_report_deliveries_status_chk"
    CHECK ("status" in ('pending', 'sent', 'failed', 'skipped')),
  CONSTRAINT "growth_report_deliveries_report_fk"
    FOREIGN KEY ("report_id") REFERENCES "growth_report_snapshots"("id") ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_report_deliveries_report_user_idx"
  ON "growth_report_deliveries" USING btree ("report_id", "user_id");
--> statement-breakpoint
CREATE INDEX "growth_report_deliveries_status_available_idx"
  ON "growth_report_deliveries" USING btree ("status", "available_at");
--> statement-breakpoint
CREATE INDEX "growth_report_deliveries_org_created_idx"
  ON "growth_report_deliveries" USING btree ("org_id", "created_at");
--> statement-breakpoint
CREATE TABLE "growth_settings" (
  "org_id" text PRIMARY KEY NOT NULL,
  "report_retention_days" integer,
  "updated_by" text NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "growth_settings_report_retention_chk"
    CHECK ("report_retention_days" is null or "report_retention_days" between 30 and 3650)
);
--> statement-breakpoint
-- Snapshots stay immutable. The two jobs that may delete them (the retention an
-- organisation chose, and deleting the organisation) say so in their own
-- transaction: SET LOCAL nexora.growth_report_purge = 'on'.
CREATE OR REPLACE FUNCTION prevent_growth_report_snapshot_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('nexora.growth_report_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Growth report snapshots are immutable';
END;
$$;
