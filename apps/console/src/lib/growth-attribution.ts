import { and, eq, isNull } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import { checkRateLimit } from "@nexora/api-kit";
import {
  db,
  growthAttributionRefs,
  growthLeads,
  growthLeadTouchpoints,
} from "@nexora/database";
import { logEvent } from "@nexora/telemetry";
import { getProductBySlug } from "@nexora/registry";
import { createAttributionToken } from "./growth-attribution-token";

const REFERENCE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export type CreateGrowthAttributionReferenceInput = {
  leadId: string;
  touchpointId: string;
  productSlug?: string | null;
};

/**
 * Creates a one-time opaque attribution reference for a lead/touchpoint pair.
 * Tenant identity is resolved from the authenticated session; the browser cannot
 * supply orgId, campaignId or a token. Only the token hash is persisted.
 *
 * This is a server-side primitive for a future first-party checkout flow. It does
 * not attach revenue or enable campaign attribution by itself.
 */
export async function createGrowthAttributionReference(
  input: CreateGrowthAttributionReferenceInput,
): Promise<{ token: string; expiresAt: string }> {
  const { orgId, userId } = await requireOrg();

  if (!isUuid(input.leadId) || !isUuid(input.touchpointId)) {
    throw new Error("Lead or touchpoint id is invalid");
  }

  const productSlug = input.productSlug?.trim() || null;
  if (productSlug && (!getProductBySlug(productSlug) || productSlug.length > 120)) {
    throw new Error("Product does not exist in the Product Registry");
  }

  const rate = await checkRateLimit(orgId, "growth-attribution-reference");
  if (rate.limited) {
    throw new Error("Attribution reference rate limit reached. Try again shortly.");
  }

  const [context] = await db
    .select({
      leadId: growthLeads.id,
      analyticsConsentStatus: growthLeads.analyticsConsentStatus,
      analyticsConsentAt: growthLeads.analyticsConsentAt,
      analyticsConsentSource: growthLeads.analyticsConsentSource,
      touchpointId: growthLeadTouchpoints.id,
    })
    .from(growthLeads)
    .innerJoin(
      growthLeadTouchpoints,
      and(
        eq(growthLeadTouchpoints.orgId, orgId),
        eq(growthLeadTouchpoints.leadId, growthLeads.id),
        eq(growthLeadTouchpoints.id, input.touchpointId),
      ),
    )
    .where(and(eq(growthLeads.orgId, orgId), eq(growthLeads.id, input.leadId)))
    .limit(1);

  if (!context) {
    throw new Error("Lead and touchpoint must belong to the active organisation");
  }
  if (
    context.analyticsConsentStatus !== "granted" ||
    !context.analyticsConsentAt ||
    !context.analyticsConsentSource
  ) {
    throw new Error("A separately recorded analytics consent is required");
  }

  const { token, tokenHash } = createAttributionToken();
  const expiresAt = new Date(Date.now() + REFERENCE_TTL_MS);

  const [created] = await db
    .insert(growthAttributionRefs)
    .values({
      orgId,
      tokenHash,
      leadId: context.leadId,
      touchpointId: context.touchpointId,
      productSlug,
      createdBy: userId,
      expiresAt,
    })
    .returning({ id: growthAttributionRefs.id });

  if (!created) throw new Error("Attribution reference could not be created");

  await logEvent({
    orgId,
    actorId: userId,
    action: "console.growth.attribution_reference.created",
    resourceType: "growth_attribution_ref",
    resourceId: created.id,
    metadata: { productSlug, expiresAt: expiresAt.toISOString() },
  });

  return { token, expiresAt: expiresAt.toISOString() };
}

/** Revoke a reference without exposing or changing its opaque token binding. */
export async function revokeGrowthAttributionReference(referenceId: string): Promise<void> {
  const { orgId, userId } = await requireOrg();
  if (!isUuid(referenceId)) throw new Error("Attribution reference id is invalid");

  const now = new Date();
  const [revoked] = await db
    .update(growthAttributionRefs)
    .set({ revokedAt: now })
    .where(
      and(
        eq(growthAttributionRefs.id, referenceId),
        eq(growthAttributionRefs.orgId, orgId),
        isNull(growthAttributionRefs.revokedAt),
      ),
    )
    .returning({ id: growthAttributionRefs.id });

  if (!revoked) throw new Error("Active attribution reference not found");

  await logEvent({
    orgId,
    actorId: userId,
    action: "console.growth.attribution_reference.revoked",
    resourceType: "growth_attribution_ref",
    resourceId: revoked.id,
  });
}
