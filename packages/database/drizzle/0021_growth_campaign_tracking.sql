-- "utm_campaign" is the label a campaign's links carry. It is set once, from the
-- name at creation, so renaming a campaign does not break links already shared.
-- The default only serves a Console that is still running the previous version.
ALTER TABLE "growth_campaigns"
  ADD COLUMN "utm_campaign" text DEFAULT 'campaign-' || left(gen_random_uuid()::text, 8) NOT NULL,
  ADD COLUMN "landing_url" text;
--> statement-breakpoint
-- Campaigns that only have the default get a label from their name.
UPDATE "growth_campaigns" SET "utm_campaign" = concat_ws('-',
  nullif(trim(both '-' from left(lower(regexp_replace("name", '[^a-zA-Z0-9]+', '-', 'g')), 60)), ''),
  left("id"::text, 8))
WHERE "utm_campaign" LIKE 'campaign-%';
--> statement-breakpoint
CREATE UNIQUE INDEX "growth_campaigns_org_utm_idx"
  ON "growth_campaigns" USING btree ("org_id", "utm_campaign");
