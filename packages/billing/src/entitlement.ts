import { and, eq } from "drizzle-orm";
import { db, productSuspensions, subscriptions, type Subscription } from "@nexora/database";
import {
  COMPLIMENTARY_ORG_IDS_ENV,
  isComplimentaryOrg,
  parseComplimentaryOrgIds,
  topPlan,
} from "./complimentary";
import { DEFAULT_TIER, getPlan, type PlanTier, type ProductId } from "./plans";

/**
 * What a product's own app needs from Core to enforce access: the plan an
 * organisation has for that product. Core is the only place a plan is bought
 * (Console checkout, one Stripe account, `webhook.ts`); every app enforces its
 * own limits from this answer, whether Core pushes it (`product-sync.ts`) or
 * the app pulls it (`/v1/internal/entitlements/:product`, or
 * `/v1/entitlements/:product` with a linked API key for a self-hosted app).
 *
 * One rule for every product, the same as Console's: a complimentary
 * organisation gets the top plan; otherwise only an `active` or `trialing`
 * subscription is paid, and anything else (no row, `past_due`, `canceled`, a
 * suspended product) is the free plan.
 */
export interface ProductEntitlement {
  org_id: string;
  product: ProductId;
  /** The plan id in the product's own vocabulary (`wirePlanId`). */
  plan_id: string;
  /** Epoch seconds the paid period ends, or null with no paid period (free, complimentary). */
  current_period_end: number | null;
  /** Granted by NEXORA (`NEXORA_COMPLIMENTARY_ORG_IDS`), not bought. */
  complimentary: boolean;
  /** The plan's limits as in the catalog, `null` meaning unlimited. Informational: the app owns enforcement. */
  limits: Record<string, number | null>;
}

const ACTIVE_STATUSES = new Set(["active", "trialing"]);

/** Products whose free plan is called Community in their own app, and on the wire. */
const COMMUNITY_PRODUCTS = new Set<ProductId>(["neurawall", "aurex", "prism"]);

/** Core's tier id as the product's app names it: the free tier is "community" for NeuraWall, AUREX and Prism. */
export function wirePlanId(product: ProductId, tier: PlanTier): string {
  return tier === DEFAULT_TIER && COMMUNITY_PRODUCTS.has(product) ? "community" : tier;
}

/** Pure decision, for a caller that already has the subscription row. */
export function resolveProductEntitlement(
  orgId: string,
  product: ProductId,
  subscription: Pick<Subscription, "planId" | "status" | "currentPeriodEnd"> | null,
  suspended = false,
): ProductEntitlement {
  const entitlement = (tier: PlanTier, periodEnd: Date | null, complimentary = false) => {
    const plan = getPlan(product, tier);
    return {
      org_id: orgId,
      product,
      plan_id: wirePlanId(product, plan.id),
      current_period_end: periodEnd ? Math.floor(periodEnd.getTime() / 1000) : null,
      complimentary,
      limits: plan.limits,
    };
  };
  // A suspension is checked first, so staff can switch a product off for anyone.
  if (suspended) return entitlement(DEFAULT_TIER, null);
  if (isComplimentaryOrg(orgId)) return entitlement(topPlan(product).id, null, true);
  if (!subscription || !ACTIVE_STATUSES.has(subscription.status)) {
    return entitlement(DEFAULT_TIER, null);
  }
  const plan = getPlan(product, subscription.planId);
  return entitlement(plan.id, plan.id === DEFAULT_TIER ? null : subscription.currentPeriodEnd);
}

export async function getProductEntitlement(
  orgId: string,
  product: ProductId,
): Promise<ProductEntitlement> {
  const [row] = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.orgId, orgId), eq(subscriptions.product, product)))
    .limit(1);
  const [suspension] = await db
    .select({ id: productSuspensions.id })
    .from(productSuspensions)
    .where(and(eq(productSuspensions.orgId, orgId), eq(productSuspensions.product, product)))
    .limit(1);
  return resolveProductEntitlement(orgId, product, row ?? null, Boolean(suspension));
}

/**
 * Every organisation Core knows a plan for in this product: each one with a
 * subscription row (active or not, so a lapsed one is reported as free) and
 * every complimentary organisation. An app reconciles its own records against
 * this list; an organisation missing from it is on the free plan.
 */
export async function listProductEntitlements(product: ProductId): Promise<ProductEntitlement[]> {
  const rows = await db.select().from(subscriptions).where(eq(subscriptions.product, product));
  const suspended = new Set(
    (
      await db
        .select({ orgId: productSuspensions.orgId })
        .from(productSuspensions)
        .where(eq(productSuspensions.product, product))
    ).map((row) => row.orgId),
  );
  const byOrg = new Map<string, ProductEntitlement>();
  for (const row of rows) {
    byOrg.set(
      row.orgId,
      resolveProductEntitlement(row.orgId, product, row, suspended.has(row.orgId)),
    );
  }
  for (const orgId of parseComplimentaryOrgIds(process.env[COMPLIMENTARY_ORG_IDS_ENV])) {
    if (!byOrg.has(orgId)) {
      byOrg.set(orgId, resolveProductEntitlement(orgId, product, null, suspended.has(orgId)));
    }
  }
  return [...byOrg.values()];
}
