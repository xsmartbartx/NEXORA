CREATE TABLE "growth_automation_outbox" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "event" text NOT NULL,
  "resource_type" text NOT NULL,
  "resource_id" uuid NOT NULL,
  "actor_id" text NOT NULL,
  "trigger_type" text NOT NULL,
  "status" text DEFAULT 'queued' NOT NULL,
  "idempotency_key" text NOT NULL,
  "attempt_count" integer DEFAULT 0 NOT NULL,
  "max_attempts" integer DEFAULT 5 NOT NULL,
  "available_at" timestamp with time zone DEFAULT now() NOT NULL,
  "started_at" timestamp with time zone,
  "finished_at" timestamp with time zone,
  "error_code" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "growth_automation_outbox_event_chk" CHECK ("event" in ('campaign.created', 'campaign.updated', 'campaign.status_changed', 'content.approval_requested', 'content.approved')),
  CONSTRAINT "growth_automation_outbox_resource_chk" CHECK ("resource_type" in ('growth_campaign', 'growth_approval')),
  CONSTRAINT "growth_automation_outbox_status_chk" CHECK ("status" in ('queued', 'running', 'succeeded', 'failed', 'cancelled', 'dead_letter')),
  CONSTRAINT "growth_automation_outbox_trigger_chk" CHECK ("trigger_type" in ('manual', 'approval')),
  CONSTRAINT "growth_automation_outbox_attempts_chk" CHECK ("attempt_count" >= 0 and "max_attempts" between 1 and 10 and "attempt_count" <= "max_attempts")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_automation_outbox_org_idempotency_idx" ON "growth_automation_outbox" USING btree ("org_id", "idempotency_key");
--> statement-breakpoint
CREATE INDEX "growth_automation_outbox_org_status_available_idx" ON "growth_automation_outbox" USING btree ("org_id", "status", "available_at");
