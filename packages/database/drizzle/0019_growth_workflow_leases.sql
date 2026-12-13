ALTER TABLE "growth_workflow_runs"
  ADD COLUMN "claimed_by" text,
  ADD COLUMN "lease_token" uuid,
  ADD COLUMN "lease_expires_at" timestamp with time zone,
  ADD COLUMN "last_heartbeat_at" timestamp with time zone;

--> statement-breakpoint
CREATE INDEX "growth_workflow_runs_expired_lease_idx"
  ON "growth_workflow_runs" USING btree ("lease_expires_at")
  WHERE "status" = 'running';

--> statement-breakpoint
ALTER TABLE "growth_workflow_runs"
  ADD CONSTRAINT "growth_workflow_runs_lease_state_chk"
  CHECK (
    ("status" = 'running' AND "claimed_by" IS NOT NULL AND "lease_token" IS NOT NULL AND "lease_expires_at" IS NOT NULL)
    OR
    ("status" <> 'running' AND "claimed_by" IS NULL AND "lease_token" IS NULL AND "lease_expires_at" IS NULL)
  );
