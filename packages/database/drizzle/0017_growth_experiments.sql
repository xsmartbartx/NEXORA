CREATE UNIQUE INDEX "growth_strategy_recommendations_org_id_idx"
  ON "growth_strategy_recommendations" USING btree ("org_id", "id");
--> statement-breakpoint
CREATE TABLE "growth_experiments" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "source_recommendation_id" uuid,
  "segment_id" uuid NOT NULL,
  "product_slug" text NOT NULL,
  "name" text NOT NULL,
  "hypothesis" text NOT NULL,
  "experiment_type" text NOT NULL,
  "primary_metric" text NOT NULL,
  "baseline_value" text,
  "target_value" text,
  "guardrail_metrics" text[] DEFAULT '{}' NOT NULL,
  "minimum_detectable_effect_pct" integer,
  "confidence_level" integer DEFAULT 95 NOT NULL,
  "statistical_power" integer DEFAULT 80 NOT NULL,
  "sample_size_target" integer,
  "success_criteria" text NOT NULL,
  "stop_criteria" text NOT NULL,
  "owner_id" text NOT NULL,
  "starts_at" timestamp with time zone,
  "ends_at" timestamp with time zone,
  "budget_cents" integer,
  "currency" text DEFAULT 'USD' NOT NULL,
  "status" text DEFAULT 'draft' NOT NULL,
  "outcome_summary" text DEFAULT '' NOT NULL,
  "decision_note" text DEFAULT '' NOT NULL,
  "created_by" text NOT NULL,
  "updated_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "growth_experiments_name_chk"
    CHECK (length(trim("name")) between 1 and 180),
  CONSTRAINT "growth_experiments_type_chk"
    CHECK ("experiment_type" in ('discovery', 'landing_page', 'messaging', 'content', 'channel', 'onboarding', 'pricing_research', 'other')),
  CONSTRAINT "growth_experiments_status_chk"
    CHECK ("status" in ('draft', 'proposed', 'approved', 'running', 'paused', 'completed', 'cancelled')),
  CONSTRAINT "growth_experiments_confidence_chk"
    CHECK ("confidence_level" in (90, 95, 99)),
  CONSTRAINT "growth_experiments_power_chk"
    CHECK ("statistical_power" in (80, 90)),
  CONSTRAINT "growth_experiments_mde_chk"
    CHECK ("minimum_detectable_effect_pct" is null or "minimum_detectable_effect_pct" between 1 and 100),
  CONSTRAINT "growth_experiments_sample_size_chk"
    CHECK ("sample_size_target" is null or "sample_size_target" > 0),
  CONSTRAINT "growth_experiments_budget_chk"
    CHECK ("budget_cents" is null or "budget_cents" >= 0),
  CONSTRAINT "growth_experiments_dates_chk"
    CHECK ("ends_at" is null or "starts_at" is null or "ends_at" >= "starts_at"),
  CONSTRAINT "growth_experiments_guardrails_chk"
    CHECK (cardinality("guardrail_metrics") <= 20),
  CONSTRAINT "growth_experiments_baseline_chk"
    CHECK ("baseline_value" is null or "baseline_value" ~ '^-?[0-9]+([.][0-9]{1,4})?$'),
  CONSTRAINT "growth_experiments_target_chk"
    CHECK ("target_value" is null or "target_value" ~ '^-?[0-9]+([.][0-9]{1,4})?$'),
  CONSTRAINT "growth_experiment_segment_fk"
    FOREIGN KEY ("org_id", "segment_id")
    REFERENCES "growth_customer_segments"("org_id", "id") ON DELETE CASCADE,
  CONSTRAINT "growth_experiment_recommendation_fk"
    FOREIGN KEY ("org_id", "source_recommendation_id")
    REFERENCES "growth_strategy_recommendations"("org_id", "id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_experiments_org_id_idx"
  ON "growth_experiments" USING btree ("org_id", "id");
--> statement-breakpoint
CREATE INDEX "growth_experiments_org_status_idx"
  ON "growth_experiments" USING btree ("org_id", "status");
--> statement-breakpoint
CREATE INDEX "growth_experiments_org_updated_idx"
  ON "growth_experiments" USING btree ("org_id", "updated_at");
