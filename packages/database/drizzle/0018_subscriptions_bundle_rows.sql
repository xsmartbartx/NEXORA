-- A bundle checkout puts several products on one Stripe Subscription, and the
-- webhook writes one row per product, so the Stripe id repeats across rows.
-- The unique constraint made the second product's insert fail.
ALTER TABLE "subscriptions" DROP CONSTRAINT IF EXISTS "subscriptions_stripe_subscription_id_unique";--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "subscriptions_stripe_subscription_idx" ON "subscriptions" USING btree ("stripe_subscription_id");
