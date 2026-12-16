import { NextResponse } from "next/server";
import { apiError } from "@nexora/api-kit";
import {
  getProductEntitlement,
  isProductId,
  listProductEntitlements,
  verifyProductSyncRequest,
} from "@nexora/billing";

const ORG_ID = /^org_[A-Za-z0-9]{10,64}$/;

/**
 * Server-to-server pull for a product's own app (the other half of Core's
 * push, `packages/billing/src/product-sync.ts`): an app asks on its own
 * schedule so a push it missed while down heals by itself.
 *
 * - `GET /v1/internal/entitlements/:product?org=org_…` → one organisation.
 * - `GET /v1/internal/entitlements/:product` → `{ entitlements: [...] }`, every
 *   organisation Core knows a plan for; one missing from it is on the free plan.
 *
 * Signed with the product's sync secret:
 * `X-Nexora-Signature = HMAC-SHA256(secret, "<X-Nexora-Timestamp>.GET <path and query>")`.
 * 404 for a product that is not wired, so the endpoint reveals nothing until it is.
 */
export async function GET(request: Request, context: { params: Promise<{ product: string }> }) {
  const { product } = await context.params;
  const url = new URL(request.url);
  if (!isProductId(product)) return apiError(404, "not_found", "Not found.");

  const signed = verifyProductSyncRequest(product, {
    timestamp: request.headers.get("x-nexora-timestamp"),
    signature: request.headers.get("x-nexora-signature"),
    message: `GET ${url.pathname}${url.search}`,
  });
  if (!signed) return apiError(404, "not_found", "Not found.");

  const org = url.searchParams.get("org");
  if (org !== null && !ORG_ID.test(org)) {
    return apiError(400, "invalid_org", "`org` must be a Clerk organisation id.");
  }
  try {
    const body = org
      ? await getProductEntitlement(org, product)
      : { entitlements: await listProductEntitlements(product) };
    return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return apiError(503, "entitlement_unavailable", "The plan could not be read. Retry later.");
  }
}
