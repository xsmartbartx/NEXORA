CREATE TABLE "growth_report_snapshots" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "title" text NOT NULL,
  "report_type" text NOT NULL,
  "period_start" timestamp with time zone NOT NULL,
  "period_end" timestamp with time zone NOT NULL,
  "snapshot" jsonb NOT NULL,
  "schema_version" integer DEFAULT 1 NOT NULL,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "growth_report_snapshots_title_chk"
    CHECK (length(trim("title")) between 1 and 180),
  CONSTRAINT "growth_report_snapshots_type_chk"
    CHECK ("report_type" in ('weekly_growth', 'monthly_growth', 'custom')),
  CONSTRAINT "growth_report_snapshots_period_chk"
    CHECK ("period_end" > "period_start"),
  CONSTRAINT "growth_report_snapshots_schema_version_chk"
    CHECK ("schema_version" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_report_snapshots_org_id_idx"
  ON "growth_report_snapshots" USING btree ("org_id", "id");
--> statement-breakpoint
CREATE INDEX "growth_report_snapshots_org_created_idx"
  ON "growth_report_snapshots" USING btree ("org_id", "created_at");
--> statement-breakpoint
CREATE INDEX "growth_report_snapshots_org_type_period_idx"
  ON "growth_report_snapshots" USING btree ("org_id", "report_type", "period_start", "period_end");
--> statement-breakpoint
CREATE FUNCTION prevent_growth_report_snapshot_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Growth report snapshots are immutable';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER growth_report_snapshots_immutable
  BEFORE UPDATE OR DELETE ON "growth_report_snapshots"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_growth_report_snapshot_mutation();
