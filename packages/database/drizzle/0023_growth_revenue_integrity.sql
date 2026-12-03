CREATE TABLE "growth_revenue_ingestion_watermarks" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "source" text NOT NULL DEFAULT 'stripe',
  "stream" text NOT NULL,
  "status" text NOT NULL DEFAULT 'unknown',
  "covered_through" timestamp with time zone,
  "last_success_at" timestamp with time zone,
  "last_failure_at" timestamp with time zone,
  "consecutive_failures" integer NOT NULL DEFAULT 0,
  "last_error_code" text,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "growth_revenue_watermarks_source_chk" CHECK ("source" in ('stripe')),
  CONSTRAINT "growth_revenue_watermarks_stream_chk" CHECK ("stream" in ('invoice_paid', 'revenue_adjustment')),
  CONSTRAINT "growth_revenue_watermarks_status_chk" CHECK ("status" in ('healthy', 'delayed', 'degraded', 'unknown')),
  CONSTRAINT "growth_revenue_watermarks_failures_chk" CHECK ("consecutive_failures" >= 0),
  CONSTRAINT "growth_revenue_watermarks_error_code_chk" CHECK ("last_error_code" is null or "last_error_code" ~ '^[a-z0-9_:-]{1,80}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_revenue_watermarks_org_source_stream_idx"
  ON "growth_revenue_ingestion_watermarks" USING btree ("org_id", "source", "stream");
--> statement-breakpoint
CREATE INDEX "growth_revenue_watermarks_org_status_idx"
  ON "growth_revenue_ingestion_watermarks" USING btree ("org_id", "status", "updated_at");
--> statement-breakpoint
CREATE TABLE "growth_revenue_integrity_exceptions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "source" text NOT NULL DEFAULT 'stripe',
  "exception_key" text NOT NULL,
  "exception_type" text NOT NULL,
  "severity" text NOT NULL DEFAULT 'warning',
  "status" text NOT NULL DEFAULT 'open',
  "reference_id" text,
  "detail_code" text,
  "occurrences" integer NOT NULL DEFAULT 1,
  "first_seen_at" timestamp with time zone NOT NULL DEFAULT now(),
  "last_seen_at" timestamp with time zone NOT NULL DEFAULT now(),
  "acknowledged_at" timestamp with time zone,
  "resolved_at" timestamp with time zone,
  "created_at" timestamp with time zone NOT NULL DEFAULT now(),
  "updated_at" timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT "growth_revenue_integrity_source_chk" CHECK ("source" in ('stripe')),
  CONSTRAINT "growth_revenue_integrity_key_chk" CHECK ("exception_key" ~ '^[a-f0-9]{64},
  CONSTRAINT "growth_revenue_integrity_type_chk" CHECK ("exception_type" in ('duplicate_event', 'unmatched_adjustment', 'currency_mismatch', 'invalid_amount', 'ingestion_gap', 'stale_source')),
  CONSTRAINT "growth_revenue_integrity_severity_chk" CHECK ("severity" in ('info', 'warning', 'critical')),
  CONSTRAINT "growth_revenue_integrity_status_chk" CHECK ("status" in ('open', 'acknowledged', 'resolved')),
  CONSTRAINT "growth_revenue_integrity_occurrences_chk" CHECK ("occurrences" > 0),
  CONSTRAINT "growth_revenue_integrity_detail_chk" CHECK ("detail_code" is null or "detail_code" ~ '^[a-z0-9_:-]{1,80}$'),
  CONSTRAINT "growth_revenue_integrity_resolution_chk" CHECK (("status" = 'resolved') = ("resolved_at" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_revenue_integrity_org_key_idx"
  ON "growth_revenue_integrity_exceptions" USING btree ("org_id", "exception_key");
--> statement-breakpoint
CREATE INDEX "growth_revenue_integrity_org_status_severity_idx"
  ON "growth_revenue_integrity_exceptions" USING btree ("org_id", "status", "severity", "last_seen_at");
--> statement-breakpoint
CREATE INDEX "growth_revenue_integrity_org_type_idx"
  ON "growth_revenue_integrity_exceptions" USING btree ("org_id", "exception_type", "last_seen_at");
--> statement-breakpoint
CREATE FUNCTION prevent_growth_revenue_integrity_exception_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'growth_revenue_integrity_exceptions must be resolved, not deleted';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER growth_revenue_integrity_exceptions_no_delete
  BEFORE DELETE ON "growth_revenue_integrity_exceptions"
  FOR EACH ROW EXECUTE FUNCTION prevent_growth_revenue_integrity_exception_delete();
),
  CONSTRAINT "growth_revenue_integrity_type_chk" CHECK ("exception_type" in ('duplicate_event', 'unmatched_adjustment', 'currency_mismatch', 'invalid_amount', 'ingestion_gap', 'stale_source')),
  CONSTRAINT "growth_revenue_integrity_severity_chk" CHECK ("severity" in ('info', 'warning', 'critical')),
  CONSTRAINT "growth_revenue_integrity_status_chk" CHECK ("status" in ('open', 'acknowledged', 'resolved')),
  CONSTRAINT "growth_revenue_integrity_occurrences_chk" CHECK ("occurrences" > 0),
  CONSTRAINT "growth_revenue_integrity_detail_chk" CHECK ("detail_code" is null or "detail_code" ~ '^[a-z0-9_:-]{1,80}$'),
  CONSTRAINT "growth_revenue_integrity_resolution_chk" CHECK (("status" = 'resolved') = ("resolved_at" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_revenue_integrity_org_key_idx"
  ON "growth_revenue_integrity_exceptions" USING btree ("org_id", "exception_key");
--> statement-breakpoint
CREATE INDEX "growth_revenue_integrity_org_status_severity_idx"
  ON "growth_revenue_integrity_exceptions" USING btree ("org_id", "status", "severity", "last_seen_at");
--> statement-breakpoint
CREATE INDEX "growth_revenue_integrity_org_type_idx"
  ON "growth_revenue_integrity_exceptions" USING btree ("org_id", "exception_type", "last_seen_at");
--> statement-breakpoint
CREATE FUNCTION prevent_growth_revenue_integrity_exception_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'growth_revenue_integrity_exceptions must be resolved, not deleted';
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER growth_revenue_integrity_exceptions_no_delete
  BEFORE DELETE ON "growth_revenue_integrity_exceptions"
  FOR EACH ROW EXECUTE FUNCTION prevent_growth_revenue_integrity_exception_delete();
