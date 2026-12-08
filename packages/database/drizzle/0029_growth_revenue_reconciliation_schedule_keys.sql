ALTER TABLE "growth_revenue_reconciliation_runs"
  ADD COLUMN "schedule_key" text;
--> statement-breakpoint
UPDATE "growth_revenue_reconciliation_runs"
SET "schedule_key" = 'legacy:' || "id"::text
WHERE "schedule_key" IS NULL;
--> statement-breakpoint
ALTER TABLE "growth_revenue_reconciliation_runs"
  ALTER COLUMN "schedule_key" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "growth_revenue_reconciliation_runs"
  ADD CONSTRAINT "growth_revenue_reconciliation_runs_schedule_key_chk"
  CHECK ("schedule_key" ~ '^[a-z0-9:_-]{1,120}$');
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_revenue_reconciliation_runs_schedule_key_idx"
  ON "growth_revenue_reconciliation_runs" ("org_id", "stream", "schedule_key");
--> statement-breakpoint
CREATE FUNCTION prevent_growth_revenue_reconciliation_schedule_key_mutation() RETURNS trigger AS $$
BEGIN
  IF NEW.schedule_key IS DISTINCT FROM OLD.schedule_key THEN
    RAISE EXCEPTION 'growth_revenue_reconciliation_runs schedule key is immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER growth_revenue_reconciliation_runs_schedule_key_immutable
  BEFORE UPDATE OF "schedule_key" ON "growth_revenue_reconciliation_runs"
  FOR EACH ROW EXECUTE FUNCTION prevent_growth_revenue_reconciliation_schedule_key_mutation();
