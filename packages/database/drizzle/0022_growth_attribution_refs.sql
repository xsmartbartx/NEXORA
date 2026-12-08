ALTER TABLE "growth_leads"
  ADD COLUMN "analytics_consent_status" text DEFAULT 'unknown' NOT NULL,
  ADD COLUMN "analytics_consent_at" timestamp with time zone,
  ADD COLUMN "analytics_consent_source" text;
--> statement-breakpoint
ALTER TABLE "growth_leads"
  ADD CONSTRAINT "growth_leads_analytics_consent_chk"
  CHECK ("analytics_consent_status" in ('unknown', 'granted', 'denied'));
--> statement-breakpoint
ALTER TABLE "growth_leads"
  ADD CONSTRAINT "growth_leads_analytics_consent_timestamp_chk"
  CHECK ("analytics_consent_status" <> 'granted' or ("analytics_consent_at" is not null and "analytics_consent_source" is not null));
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_leads_org_id_idx" ON "growth_leads" USING btree ("org_id", "id");
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_lead_touchpoints_org_lead_id_idx" ON "growth_lead_touchpoints" USING btree ("org_id", "lead_id", "id");
--> statement-breakpoint
CREATE TABLE "growth_attribution_refs" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "org_id" text NOT NULL,
  "token_hash" text NOT NULL,
  "lead_id" uuid NOT NULL,
  "touchpoint_id" uuid NOT NULL,
  "product_slug" text,
  "created_by" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "expires_at" timestamp with time zone NOT NULL,
  "revoked_at" timestamp with time zone,
  CONSTRAINT "growth_attribution_refs_hash_chk" CHECK ("token_hash" ~ '^[a-f0-9]{64}$'),
  CONSTRAINT "growth_attribution_refs_expiry_chk" CHECK ("expires_at" > "created_at"),
  CONSTRAINT "growth_attribution_refs_revoked_chk" CHECK ("revoked_at" is null or "revoked_at" >= "created_at"),
  CONSTRAINT "growth_attribution_refs_product_chk" CHECK ("product_slug" is null or length(trim("product_slug")) between 1 and 120)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_attribution_refs_token_hash_idx" ON "growth_attribution_refs" USING btree ("token_hash");
--> statement-breakpoint
CREATE INDEX "growth_attribution_refs_org_lead_created_idx" ON "growth_attribution_refs" USING btree ("org_id", "lead_id", "created_at");
--> statement-breakpoint
CREATE INDEX "growth_attribution_refs_org_touchpoint_idx" ON "growth_attribution_refs" USING btree ("org_id", "touchpoint_id");
--> statement-breakpoint
ALTER TABLE "growth_attribution_refs"
  ADD CONSTRAINT "growth_attribution_ref_lead_tenant_fk"
  FOREIGN KEY ("org_id", "lead_id") REFERENCES "growth_leads" ("org_id", "id") ON DELETE CASCADE;
--> statement-breakpoint
ALTER TABLE "growth_attribution_refs"
  ADD CONSTRAINT "growth_attribution_ref_touchpoint_tenant_fk"
  FOREIGN KEY ("org_id", "lead_id", "touchpoint_id") REFERENCES "growth_lead_touchpoints" ("org_id", "lead_id", "id") ON DELETE CASCADE;
--> statement-breakpoint
CREATE FUNCTION prevent_growth_attribution_ref_rebinding() RETURNS trigger AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.org_id IS DISTINCT FROM OLD.org_id
    OR NEW.token_hash IS DISTINCT FROM OLD.token_hash
    OR NEW.lead_id IS DISTINCT FROM OLD.lead_id
    OR NEW.touchpoint_id IS DISTINCT FROM OLD.touchpoint_id
    OR NEW.product_slug IS DISTINCT FROM OLD.product_slug
    OR NEW.created_by IS DISTINCT FROM OLD.created_by
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.expires_at IS DISTINCT FROM OLD.expires_at
    OR (OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at)
    OR (NEW.revoked_at IS NOT NULL AND NEW.revoked_at < OLD.created_at)
  THEN
    RAISE EXCEPTION 'growth_attribution_refs bindings are immutable; revocation is one-way';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER growth_attribution_refs_no_rebinding
  BEFORE UPDATE ON "growth_attribution_refs"
  FOR EACH ROW EXECUTE FUNCTION prevent_growth_attribution_ref_rebinding();
