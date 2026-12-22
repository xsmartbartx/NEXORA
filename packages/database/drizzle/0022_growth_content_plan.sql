-- The day an item is planned for, and a person's record of where which version was published.
-- Nothing reads these to publish anything.
ALTER TABLE "growth_content_items"
  ADD COLUMN "planned_for" date,
  ADD COLUMN "published_at" timestamp with time zone,
  ADD COLUMN "published_version" integer,
  ADD COLUMN "published_url" text;
--> statement-breakpoint
-- Shown under the title in search results. Part of the version, so an approval covers it.
ALTER TABLE "growth_content_versions" ADD COLUMN "search_description" text;
