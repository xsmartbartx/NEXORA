import { NextResponse } from "next/server";
import { apiError, PRISM_LINK_SCOPE, requireScope, withApiKey } from "@nexora/api-kit";
import { getProductEntitlement } from "@nexora/billing";

/**
 * C-ENT for Prism, which is hosted by its customers and therefore cannot be
 * called back: an instance pulls its organisation's plan with an API key
 * carrying the `prism:link` scope. The organisation comes from the key, never
 * from the request, so a key can only ever read its own organisation's plan.
 * Same shape as `/v1/internal/entitlements/:product`.
 */
export async function GET(request: Request) {
  return withApiKey(request, "prism", async (key) => {
    const denied = requireScope(key, PRISM_LINK_SCOPE);
    if (denied) return denied;
    try {
      const entitlement = await getProductEntitlement(key.orgId, "prism");
      return NextResponse.json(entitlement, { headers: { "Cache-Control": "no-store" } });
    } catch {
      return apiError(503, "entitlement_unavailable", "The plan could not be read. Retry later.");
    }
  });
}
