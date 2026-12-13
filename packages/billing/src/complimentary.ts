import { PLAN_CATALOG, type Plan, type ProductId } from "./plans";

/**
 * Complimentary organisations: NEXORA's own organisation (and any other the
 * operator chooses) get the top plan of every product without a Stripe
 * subscription. The list is configuration, not code — a comma-separated env
 * var of Clerk organisation ids (`NEXORA_COMPLIMENTARY_ORG_IDS`), so no
 * customer can opt into it and nothing about a specific account is
 * hard-coded in the repository.
 *
 * It is keyed by organisation id rather than by email because every plan
 * check (Console, the API's key-authenticated routes, NeuraWall's pull)
 * already has the organisation id and none of them has a signed-in user to
 * read an email from. An org id is also stable: it can't be claimed by
 * someone who registers or verifies an address later.
 *
 * A complimentary organisation still honours product suspensions — those are
 * checked before the plan, so staff can switch a product off for it like for
 * anyone else.
 */
export const COMPLIMENTARY_ORG_IDS_ENV = "NEXORA_COMPLIMENTARY_ORG_IDS";

export function parseComplimentaryOrgIds(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
}

/** Read on every call (not cached at import) so a changed env takes effect on the next request in dev and tests. */
export function isComplimentaryOrg(
  orgId: string | null | undefined,
  raw: string | undefined = process.env[COMPLIMENTARY_ORG_IDS_ENV],
): boolean {
  if (!orgId) return false;
  return parseComplimentaryOrgIds(raw).has(orgId);
}

/**
 * The highest plan a product sells: the one with the highest monthly price.
 * Derived from the catalog rather than named per product, so a new top tier
 * (or a new product) is picked up without touching this file.
 */
export function topPlan(product: ProductId): Plan {
  const [first, ...rest] = PLAN_CATALOG[product];
  return rest.reduce<Plan>(
    (best, plan) => (plan.priceCents.month > best.priceCents.month ? plan : best),
    first!,
  );
}
