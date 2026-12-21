/**
 * The plan catalog: Sentinel, CSPM and Gateway are each billed and tiered
 * independently — five tiers per product (Free/Starter/Pro/Business/Scale)
 * — rather than one combined "NEXORA Pro" covering all three at a single
 * price. An organisation can be on a different tier of each product at
 * once; `subscriptions` (packages/database) has one row per
 * (orgId, product), not one per orgId.
 *
 * Design principles behind the tiers and limits (not just arbitrary
 * numbers):
 * - Every paid tier is a real, generous-but-finite quota, never literal
 *   "unlimited" — a flat monthly price against unbounded usage is the
 *   fastest way to lose money on the customers who use the product most.
 * - Starter exists specifically to remove the $0 → $29-ish cliff: a
 *   customer who outgrows Free but doesn't yet need Pro's full quota has
 *   somewhere to land instead of churning at the price jump.
 * - Scale is priced and sized to capture the customer who would otherwise
 *   need a custom/Enterprise conversation — a real self-serve SKU instead
 *   of a slow sales cycle, at a price where margin stays very healthy even
 *   under heavy use.
 * - Annual price is always exactly 20% off monthly (`yearlyPrice`) — one
 *   formula, not five hand-picked numbers that can drift out of sync.
 *
 * Stripe price IDs are env-configured (`STRIPE_PRICE_ID_<PRODUCT>_<TIER>`,
 * `..._YEARLY` for the annual price) because they differ per Stripe account
 * and mode (test vs live).
 */
export type BillingInterval = "month" | "year";
export type NativeProductId = "sentinel" | "cspm" | "gateway";
export type ProductId =
  NativeProductId | "vigilo" | "neurawall" | "codereviewer" | "omniflow" | "aurex" | "prism";
/** `team` is CodeReviewer's and OmniFlow's top plan, `quant` an AUREX plan; the five-tier products never use them. */
export type PlanTier =
  "free" | "starter" | "pro" | "business" | "scale" | "enterprise" | "team" | "quant";

export interface Plan {
  id: PlanTier;
  product: ProductId;
  name: string;
  /** Price per billing interval, in US cents. */
  priceCents: Record<BillingInterval, number>;
  /** Stripe price ID per interval — `null` for the free plan or an interval that isn't configured. */
  stripePriceIds: Record<BillingInterval, string | null>;
  limits: Record<string, number | null>;
  /** Sold through sales, not self-serve checkout (no price here, no Stripe id). Console shows "Contact sales"; the plan can still be granted (complimentary). */
  contactSales?: boolean;
}

/** Annual price is always monthly × 12 × 0.8 (20% off), rounded to the cent. */
function yearlyPrice(monthlyCents: number): number {
  return Math.round(monthlyCents * 12 * 0.8);
}

function stripeEnvIds(envKey: string): Record<BillingInterval, string | null> {
  return {
    month: process.env[`STRIPE_PRICE_ID_${envKey}`] || null,
    year: process.env[`STRIPE_PRICE_ID_${envKey}_YEARLY`] || null,
  };
}

function tier(
  product: ProductId,
  id: PlanTier,
  name: string,
  monthlyCents: number,
  envKey: string | null,
  limits: Record<string, number | null>,
  /** Only for a price that already exists in Stripe with its own annual amount (Vigilo Pro); otherwise annual is always `yearlyPrice`. */
  yearlyCentsOverride?: number,
): Plan {
  return {
    id,
    product,
    name,
    priceCents: {
      month: monthlyCents,
      year: monthlyCents === 0 ? 0 : (yearlyCentsOverride ?? yearlyPrice(monthlyCents)),
    },
    stripePriceIds: envKey ? stripeEnvIds(envKey) : { month: null, year: null },
    limits,
  };
}

const sentinelPlans: Plan[] = [
  tier("sentinel", "free", "Free", 0, null, { "sentinel.scan": 20 }),
  tier("sentinel", "starter", "Starter", 900, "SENTINEL_STARTER", { "sentinel.scan": 150 }),
  tier("sentinel", "pro", "Pro", 2900, "SENTINEL_PRO", { "sentinel.scan": 1500 }),
  tier("sentinel", "business", "Business", 7900, "SENTINEL_BUSINESS", { "sentinel.scan": 7500 }),
  tier("sentinel", "scale", "Scale", 24900, "SENTINEL_SCALE", { "sentinel.scan": 40000 }),
];

const cspmPlans: Plan[] = [
  tier("cspm", "free", "Free", 0, null, { "cspm.scan": 10 }),
  tier("cspm", "starter", "Starter", 1900, "CSPM_STARTER", { "cspm.scan": 75 }),
  tier("cspm", "pro", "Pro", 4900, "CSPM_PRO", { "cspm.scan": 750 }),
  tier("cspm", "business", "Business", 14900, "CSPM_BUSINESS", { "cspm.scan": 3500 }),
  tier("cspm", "scale", "Scale", 39900, "CSPM_SCALE", { "cspm.scan": 20000 }),
];

const gatewayPlans: Plan[] = [
  tier("gateway", "free", "Free", 0, null, { "gateway.proxy": 100 }),
  tier("gateway", "starter", "Starter", 1900, "GATEWAY_STARTER", { "gateway.proxy": 1500 }),
  tier("gateway", "pro", "Pro", 5900, "GATEWAY_PRO", { "gateway.proxy": 12000 }),
  tier("gateway", "business", "Business", 19900, "GATEWAY_BUSINESS", { "gateway.proxy": 60000 }),
  tier("gateway", "scale", "Scale", 59900, "GATEWAY_SCALE", { "gateway.proxy": 300000 }),
];

/**
 * Vigilo is a two-plan product (Free and one Pro), not the five-tier ladder
 * above, and it reuses the Stripe prices Vigilo already sells: $29/month and
 * $290/year (not the 20%-off formula, which would not match the price that
 * actually exists). Pro's 300 on-demand scans a month is a fair-use ceiling
 * (scans of its 25 monitored targets don't count), matching Vigilo's own
 * `scans_per_month_limit`. Access enforcement stays inside Vigilo; Core owns the
 * subscription and tells Vigilo the resulting plan (see `product-sync.ts`).
 */
const vigiloPlans: Plan[] = [
  tier("vigilo", "free", "Free", 0, null, { "vigilo.scan": 3 }),
  tier("vigilo", "pro", "Pro", 2900, "VIGILO_PRO", { "vigilo.scan": 300 }, 29000),
];

/**
 * NeuraWall is an AI-assisted firewall that customers host themselves, so its
 * plan is the organisation's, not a quota Core meters. Four plans, reusing the
 * Stripe prices NeuraWall already sells (monthly, and a yearly price of ten
 * months rather than the 20%-off formula). Core owns the subscription for an
 * installation linked to the organisation; the installation pulls the resulting
 * plan (`GET /v1/entitlements/neurawall`) and enforces its own limits. The
 * limit below is informational (enforcement nodes), shown in Console. "Free" is
 * NeuraWall's Community plan; an installation not linked to an organisation runs
 * on it. Enterprise Dedicated is quoted by sales and has no price here.
 */
const neurawallPlans: Plan[] = [
  tier("neurawall", "free", "Community", 0, null, { "neurawall.nodes": 1 }),
  tier("neurawall", "pro", "Pro", 14900, "NEURAWALL_PRO", { "neurawall.nodes": 5 }, 149000),
  tier(
    "neurawall",
    "business",
    "Business",
    49900,
    "NEURAWALL_BUSINESS",
    { "neurawall.nodes": 25 },
    499000,
  ),
  tier(
    "neurawall",
    "enterprise",
    "Enterprise",
    300000,
    "NEURAWALL_ENTERPRISE",
    { "neurawall.nodes": 100 },
    3000000,
  ),
];

/**
 * CodeReviewer reviews GitHub pull requests with Claude; a plan is a monthly review
 * quota for the GitHub accounts linked to the organisation. Three plans reusing the
 * monthly Stripe prices CodeReviewer already sells ($39 and $149), plus yearly prices
 * of ten months ($390 and $1,490), the same convention as NeuraWall and Prism rather
 * than the 20%-off formula. Access enforcement stays inside CodeReviewer; Core owns the
 * subscription and tells CodeReviewer the resulting plan (see `product-sync.ts`). An
 * unlinked GitHub account is on Free.
 */
const codereviewerPlans: Plan[] = [
  tier("codereviewer", "free", "Free", 0, null, { "codereviewer.review": 20 }),
  tier(
    "codereviewer",
    "pro",
    "Pro",
    3900,
    "CODEREVIEWER_PRO",
    { "codereviewer.review": 250 },
    39000,
  ),
  tier(
    "codereviewer",
    "team",
    "Team",
    14900,
    "CODEREVIEWER_TEAM",
    { "codereviewer.review": 1000 },
    149000,
  ),
];

/**
 * OmniFlow runs durable workflows; a plan is a monthly quota of workflow runs.
 * Three plans at the prices OmniFlow already sold ($19 and $49 a month), monthly
 * only. OmniFlow enforces its own run quota and is told the plan by Core.
 */
const omniflowPlans: Plan[] = [
  tier("omniflow", "free", "Free", 0, null, { "omniflow.run": 25 }),
  tier("omniflow", "pro", "Pro", 1900, "OMNIFLOW_PRO", { "omniflow.run": 500 }),
  tier("omniflow", "team", "Team", 4900, "OMNIFLOW_TEAM", { "omniflow.run": 2500 }),
].map(monthlyOnly);

/**
 * AUREX is a financial research terminal; a plan is a set of features plus a
 * daily quota of AI research questions (the limit below). Pro ($29) and Business
 * ($99) reuse the monthly Stripe prices AUREX already sold; Quant and Enterprise
 * are sold through sales. "Free" is AUREX's Community plan. AUREX enforces its
 * own features and quotas and is told the plan by Core. A question runs up to
 * eight Claude Haiku 5.5 turns (about $0.01); the daily quotas keep a customer
 * who uses all of them above a 65% gross margin, and match AUREX's own plans.
 */
const aurexPlans: Plan[] = [
  tier("aurex", "free", "Community", 0, null, { "aurex.question_per_day": 5 }),
  tier("aurex", "pro", "Pro", 2900, "AUREX_PRO", { "aurex.question_per_day": 25 }),
  {
    ...tier("aurex", "quant", "Quant", 0, null, { "aurex.question_per_day": 50 }),
    contactSales: true,
  },
  tier("aurex", "business", "Business", 9900, "AUREX_BUSINESS", { "aurex.question_per_day": 100 }),
  {
    ...tier("aurex", "enterprise", "Enterprise", 0, null, { "aurex.question_per_day": null }),
    contactSales: true,
  },
].map(monthlyOnly);

/**
 * Prism is self-hosted spreadsheet reporting, priced per instance: Community,
 * Pro ($49 a month or $490 a year) and Business ($199 or $1,990), the prices
 * Prism already listed. A Prism instance is linked to the organisation with an
 * API key and pulls its plan (`GET /v1/entitlements/prism`). The limit is users
 * per instance. "Free" is Prism's Community plan.
 */
const prismPlans: Plan[] = [
  tier("prism", "free", "Community", 0, null, { "prism.users": 5 }),
  tier("prism", "pro", "Pro", 4900, "PRISM_PRO", { "prism.users": 25 }, 49000),
  tier("prism", "business", "Business", 19900, "PRISM_BUSINESS", { "prism.users": null }, 199000),
];

/** A plan sold monthly only: no annual price, and no annual Stripe id even if one is configured. */
function monthlyOnly(plan: Plan): Plan {
  return {
    ...plan,
    priceCents: { ...plan.priceCents, year: 0 },
    stripePriceIds: { ...plan.stripePriceIds, year: null },
  };
}

export const PRODUCT_IDS: ProductId[] = [
  "sentinel",
  "cspm",
  "gateway",
  "vigilo",
  "neurawall",
  "codereviewer",
  "omniflow",
  "aurex",
  "prism",
];

/** Products that can be combined in a bundle checkout (the three native, five-tier products). */
export const BUNDLE_PRODUCT_IDS: NativeProductId[] = ["sentinel", "cspm", "gateway"];

/** Products whose access their own app enforces: Core records the subscription and tells the app the plan (`product-sync.ts`), but Core meters none of their usage. */
export const EXTERNALLY_ENFORCED_PRODUCT_IDS: ProductId[] = [
  "vigilo",
  "neurawall",
  "codereviewer",
  "omniflow",
  "aurex",
  "prism",
];

export const PLAN_CATALOG: Record<ProductId, Plan[]> = {
  sentinel: sentinelPlans,
  cspm: cspmPlans,
  gateway: gatewayPlans,
  vigilo: vigiloPlans,
  neurawall: neurawallPlans,
  codereviewer: codereviewerPlans,
  omniflow: omniflowPlans,
  aurex: aurexPlans,
  prism: prismPlans,
};

/** Flat view across every product's tiers — for callers that don't care which product a plan belongs to (e.g. admin's product-suspension list). */
export const PLANS: Plan[] = [
  ...sentinelPlans,
  ...cspmPlans,
  ...gatewayPlans,
  ...vigiloPlans,
  ...neurawallPlans,
  ...codereviewerPlans,
  ...omniflowPlans,
  ...aurexPlans,
  ...prismPlans,
];

export const DEFAULT_TIER: PlanTier = "free";

export function getPlansForProduct(product: ProductId): Plan[] {
  return PLAN_CATALOG[product];
}

export function getPlan(product: ProductId, tierId: string): Plan {
  return (
    PLAN_CATALOG[product].find((p) => p.id === tierId) ??
    PLAN_CATALOG[product].find((p) => p.id === DEFAULT_TIER)!
  );
}

export function isProductId(value: string): value is ProductId {
  return (PRODUCT_IDS as string[]).includes(value);
}

export function isBundleProductId(value: string): value is NativeProductId {
  return (BUNDLE_PRODUCT_IDS as string[]).includes(value);
}

/**
 * The bundle discount ladder (percent off): checking out for 2 products at
 * once saves 8%, 3 products saves 12%. Deliberately shallow — the bundle's
 * value is convenience and cross-sell, not a race to the bottom on margin,
 * so this stays well short of stacking with the existing 20%-off-annual
 * discount into something that guts a single product's own price.
 */
export const BUNDLE_DISCOUNTS: Record<number, number> = { 2: 8, 3: 12 };

/** 0 for a single product (no bundle), else the ladder above. */
export function bundleDiscountPercent(productCount: number): number {
  return BUNDLE_DISCOUNTS[productCount] ?? 0;
}

/** The real saving of paying yearly instead of monthly, rounded to a whole percent (0 for a free or monthly-only plan). The five-tier products come to 20%; Vigilo Pro's existing $290 price comes to 17%. */
export function yearlySavingsPercent(plan: Plan): number {
  const { month, year } = plan.priceCents;
  if (month <= 0 || year <= 0) return 0;
  return Math.max(0, Math.round((1 - year / (month * 12)) * 100));
}
