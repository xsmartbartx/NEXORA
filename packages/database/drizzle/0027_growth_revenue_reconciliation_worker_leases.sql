ALTER TABLE "growth_revenue_reconciliation_runs"
  ADD COLUMN "worker_lease_token_hash" text,
  ADD COLUMN "worker_lease_expires_at" timestamp with time zone,
  ADD COLUMN "worker_attempts" integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE "growth_revenue_reconciliation_runs"
  ADD CONSTRAINT "growth_revenue_reconciliation_runs_worker_attempts_chk"
    CHECK ("worker_attempts" >= 0),
  ADD CONSTRAINT "growth_revenue_reconciliation_runs_worker_lease_pair_chk"
    CHECK (("worker_lease_token_hash" IS NULL AND "worker_lease_expires_at" IS NULL)
      OR ("worker_lease_token_hash" IS NOT NULL AND "worker_lease_expires_at" IS NOT NULL));
--> statement-breakpoint
CREATE INDEX "growth_revenue_reconciliation_runs_worker_lease_idx"
  ON "growth_revenue_reconciliation_runs" ("org_id", "status", "worker_lease_expires_at");
--> statement-breakpoint
CREATE OR REPLACE FUNCTION prevent_growth_revenue_reconciliation_run_rebinding() RETURNS trigger AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.source IS DISTINCT FROM OLD.source OR NEW.stream IS DISTINCT FROM OLD.stream OR NEW.window_start IS DISTINCT FROM OLD.window_start OR NEW.window_end IS DISTINCT FROM OLD.window_end OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.pages_scanned < OLD.pages_scanned OR NEW.source_records_scanned < OLD.source_records_scanned OR NEW.local_records_matched < OLD.local_records_matched OR NEW.missing_local_records < OLD.missing_local_records OR NEW.unmatched_local_records < OLD.unmatched_local_records OR NEW.conflicts < OLD.conflicts OR NEW.failed_pages < OLD.failed_pages OR NEW.worker_attempts < OLD.worker_attempts
    OR (OLD.pagination_complete AND NOT NEW.pagination_complete) OR (OLD.comparison_completed_at IS NOT NULL AND NEW.comparison_completed_at IS DISTINCT FROM OLD.comparison_completed_at) OR (OLD.source_snapshot_at IS NOT NULL AND NEW.source_snapshot_at IS DISTINCT FROM OLD.source_snapshot_at) OR (OLD.status IN ('completed', 'failed')) THEN
    RAISE EXCEPTION 'growth_revenue_reconciliation_runs identity and progress are monotonic';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
