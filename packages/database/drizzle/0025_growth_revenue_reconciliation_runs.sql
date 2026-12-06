CREATE TABLE "growth_revenue_reconciliation_runs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "source" text NOT NULL DEFAULT 'stripe',
  "stream" text NOT NULL,
  "window_start" timestamp with time zone NOT NULL,
  "window_end" timestamp with time zone NOT NULL,
  "source_snapshot_at" timestamp with time zone,
  "status" text NOT NULL DEFAULT 'queued',
  "pagination_complete" boolean NOT NULL DEFAULT false,
  "comparison_completed_at" timestamp with time zone,
  "pages_scanned" integer NOT NULL DEFAULT 0,
  "source_records_scanned" integer NOT NULL DEFAULT 0,
  "local_records_matched" integer NOT NULL DEFAULT 0,
  "missing_local_records" integer NOT NULL DEFAULT 0,
  "unmatched_local_records" integer NOT NULL DEFAULT 0,
  "conflicts" integer NOT NULL DEFAULT 0,
  "failed_pages" integer NOT NULL DEFAULT 0,
  "failure_code" text,
  "started_at" timestamp with time zone,
  "finished_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "growth_revenue_reconciliation_runs_source_chk" CHECK ("source" = 'stripe'),
  CONSTRAINT "growth_revenue_reconciliation_runs_stream_chk" CHECK ("stream" in ('invoice_paid', 'revenue_adjustment')),
  CONSTRAINT "growth_revenue_reconciliation_runs_status_chk" CHECK ("status" in ('queued', 'running', 'partial', 'completed', 'failed')),
  CONSTRAINT "growth_revenue_reconciliation_runs_window_chk" CHECK ("window_end" > "window_start"),
  CONSTRAINT "growth_revenue_reconciliation_runs_counts_chk" CHECK ("pages_scanned" >= 0 AND "source_records_scanned" >= 0 AND "local_records_matched" >= 0 AND "missing_local_records" >= 0 AND "unmatched_local_records" >= 0 AND "conflicts" >= 0 AND "failed_pages" >= 0),
  CONSTRAINT "growth_revenue_reconciliation_runs_failure_chk" CHECK ("failure_code" is null or "failure_code" ~ '^[a-z0-9_:-]{1,80}$'),
  CONSTRAINT "growth_revenue_reconciliation_runs_finish_chk" CHECK (("status" in ('completed', 'failed') AND "finished_at" is not null) OR ("status" in ('queued', 'running', 'partial') AND "finished_at" is null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_revenue_reconciliation_runs_org_id_idx" ON "growth_revenue_reconciliation_runs" ("org_id", "id");
--> statement-breakpoint
CREATE INDEX "growth_revenue_reconciliation_runs_org_window_idx" ON "growth_revenue_reconciliation_runs" ("org_id", "stream", "window_start", "window_end");
--> statement-breakpoint
CREATE INDEX "growth_revenue_reconciliation_runs_org_status_idx" ON "growth_revenue_reconciliation_runs" ("org_id", "status", "updated_at");
--> statement-breakpoint
CREATE TABLE "growth_revenue_reconciliation_checkpoints" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "run_id" uuid NOT NULL,
  "stream" text NOT NULL,
  "cursor_after" text,
  "pages_scanned" integer NOT NULL DEFAULT 0,
  "records_scanned" integer NOT NULL DEFAULT 0,
  "pagination_complete" boolean NOT NULL DEFAULT false,
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "growth_revenue_reconciliation_checkpoints_stream_chk" CHECK ("stream" in ('invoice_paid', 'revenue_adjustment')),
  CONSTRAINT "growth_revenue_reconciliation_checkpoints_cursor_chk" CHECK ("cursor_after" is null or length("cursor_after") between 1 and 255),
  CONSTRAINT "growth_revenue_reconciliation_checkpoints_counts_chk" CHECK ("pages_scanned" >= 0 AND "records_scanned" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_revenue_reconciliation_checkpoints_org_run_idx" ON "growth_revenue_reconciliation_checkpoints" ("org_id", "run_id");
--> statement-breakpoint
ALTER TABLE "growth_revenue_reconciliation_checkpoints" ADD CONSTRAINT "growth_revenue_reconciliation_checkpoints_run_fk" FOREIGN KEY ("org_id", "run_id") REFERENCES "growth_revenue_reconciliation_runs" ("org_id", "id") ON DELETE RESTRICT;
--> statement-breakpoint
CREATE FUNCTION prevent_growth_revenue_reconciliation_run_rebinding() RETURNS trigger AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.org_id IS DISTINCT FROM OLD.org_id OR NEW.source IS DISTINCT FROM OLD.source OR NEW.stream IS DISTINCT FROM OLD.stream OR NEW.window_start IS DISTINCT FROM OLD.window_start OR NEW.window_end IS DISTINCT FROM OLD.window_end OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.pages_scanned < OLD.pages_scanned OR NEW.source_records_scanned < OLD.source_records_scanned OR NEW.local_records_matched < OLD.local_records_matched OR NEW.missing_local_records < OLD.missing_local_records OR NEW.unmatched_local_records < OLD.unmatched_local_records OR NEW.conflicts < OLD.conflicts OR NEW.failed_pages < OLD.failed_pages
    OR (OLD.pagination_complete AND NOT NEW.pagination_complete) OR (OLD.comparison_completed_at IS NOT NULL AND NEW.comparison_completed_at IS DISTINCT FROM OLD.comparison_completed_at) OR (OLD.source_snapshot_at IS NOT NULL AND NEW.source_snapshot_at IS DISTINCT FROM OLD.source_snapshot_at) OR (OLD.status IN ('completed', 'failed')) THEN
    RAISE EXCEPTION 'growth_revenue_reconciliation_runs identity and progress are monotonic';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER growth_revenue_reconciliation_runs_no_rebinding BEFORE UPDATE ON "growth_revenue_reconciliation_runs" FOR EACH ROW EXECUTE FUNCTION prevent_growth_revenue_reconciliation_run_rebinding();
--> statement-breakpoint
CREATE FUNCTION prevent_growth_revenue_reconciliation_run_delete() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'growth_revenue_reconciliation_runs are retained for audit'; END; $$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER growth_revenue_reconciliation_runs_no_delete BEFORE DELETE ON "growth_revenue_reconciliation_runs" FOR EACH ROW EXECUTE FUNCTION prevent_growth_revenue_reconciliation_run_delete();

--> statement-breakpoint
CREATE FUNCTION prevent_growth_revenue_reconciliation_checkpoint_rollback() RETURNS trigger AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.org_id IS DISTINCT FROM OLD.org_id
    OR NEW.run_id IS DISTINCT FROM OLD.run_id
    OR NEW.stream IS DISTINCT FROM OLD.stream
    OR NEW.pages_scanned < OLD.pages_scanned
    OR NEW.records_scanned < OLD.records_scanned
    OR (OLD.pagination_complete AND NOT NEW.pagination_complete)
  THEN
    RAISE EXCEPTION 'growth_revenue_reconciliation_checkpoints cannot roll back';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER growth_revenue_reconciliation_checkpoints_no_rollback
  BEFORE UPDATE ON "growth_revenue_reconciliation_checkpoints"
  FOR EACH ROW EXECUTE FUNCTION prevent_growth_revenue_reconciliation_checkpoint_rollback();
--> statement-breakpoint
CREATE FUNCTION prevent_growth_revenue_reconciliation_checkpoint_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'growth_revenue_reconciliation_checkpoints are retained for audit';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER growth_revenue_reconciliation_checkpoints_no_delete
  BEFORE DELETE ON "growth_revenue_reconciliation_checkpoints"
  FOR EACH ROW EXECUTE FUNCTION prevent_growth_revenue_reconciliation_checkpoint_delete();
