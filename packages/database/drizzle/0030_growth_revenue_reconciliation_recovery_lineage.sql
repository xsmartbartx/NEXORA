ALTER TABLE "growth_revenue_reconciliation_runs"
  ADD COLUMN "recovery_of_run_id" uuid;
--> statement-breakpoint
ALTER TABLE "growth_revenue_reconciliation_runs"
  ADD CONSTRAINT "growth_revenue_reconciliation_runs_recovery_fk"
  FOREIGN KEY ("org_id", "recovery_of_run_id")
  REFERENCES "growth_revenue_reconciliation_runs" ("org_id", "id")
  ON DELETE RESTRICT;
--> statement-breakpoint
CREATE INDEX "growth_revenue_reconciliation_runs_recovery_idx"
  ON "growth_revenue_reconciliation_runs" ("org_id", "recovery_of_run_id");
--> statement-breakpoint
CREATE FUNCTION prevent_growth_revenue_reconciliation_recovery_rebinding() RETURNS trigger AS $$
BEGIN
  IF NEW.recovery_of_run_id IS DISTINCT FROM OLD.recovery_of_run_id THEN
    RAISE EXCEPTION 'growth_revenue_reconciliation_runs recovery lineage is immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER growth_revenue_reconciliation_runs_recovery_immutable
  BEFORE UPDATE OF "recovery_of_run_id" ON "growth_revenue_reconciliation_runs"
  FOR EACH ROW EXECUTE FUNCTION prevent_growth_revenue_reconciliation_recovery_rebinding();
