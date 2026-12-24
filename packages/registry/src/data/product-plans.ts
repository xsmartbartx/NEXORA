import type { ProductPlan } from "../types";

/**
 * Display-only price reference per product, for surfaces that want to show
 * "from $X/mo" without importing `@nexora/billing` (registry has no
 * dependency on billing — `price_reference` is a human string, not a cent
 * value, precisely so it can't silently drift into double-counting as a
 * second source of billing truth). Kept in sync by hand with
 * `packages/billing/src/plans.ts`'s Free/Starter tier prices; the actual
 * checkout, entitlements and Stripe price IDs all still come from
 * `@nexora/billing` alone.
 *
 * Every product is billed in Core (`packages/billing/src/plans.ts` is the
 * one price list); each product's app only enforces the plan Core tells it.
 * Vigilo and NeuraWall have no records here because their product pages
 * redirect to their own sites.
 */
export const productPlans: ProductPlan[] = [
  { product: "sentinel", name: "Free", limits: "20 scans/mo", price_reference: "$0" },
  { product: "sentinel", name: "Starter", limits: "150 scans/mo", price_reference: "From $9/mo" },

  { product: "cspm", name: "Free", limits: "10 scans/mo", price_reference: "$0" },
  { product: "cspm", name: "Starter", limits: "75 scans/mo", price_reference: "From $19/mo" },

  { product: "gateway", name: "Free", limits: "100 calls/mo", price_reference: "$0" },
  { product: "gateway", name: "Starter", limits: "1,500 calls/mo", price_reference: "From $19/mo" },

  { product: "codereviewer", name: "Free", limits: "20 reviews/mo", price_reference: "$0" },
  {
    product: "codereviewer",
    name: "Pro",
    limits: "250 reviews/mo",
    price_reference: "From $39/mo",
  },

  { product: "prism", name: "Community", limits: "5 users, 10 datasets", price_reference: "$0" },
  {
    product: "prism",
    name: "Pro",
    limits: "25 users, unlimited datasets",
    price_reference: "From $49/mo",
  },

  {
    product: "aurex",
    name: "Community",
    limits: "5 AI questions/day, 1 portfolio",
    price_reference: "$0",
  },
  {
    product: "aurex",
    name: "Pro",
    limits: "25 AI questions/day, alerts and simulations",
    price_reference: "From $29/mo",
  },

  { product: "omniflow", name: "Free", limits: "25 runs/mo", price_reference: "$0" },
  { product: "omniflow", name: "Pro", limits: "500 runs/mo", price_reference: "From $19/mo" },
  { product: "omniflow", name: "Team", limits: "2,500 runs/mo", price_reference: "From $49/mo" },
];
