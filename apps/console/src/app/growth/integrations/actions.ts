"use server";

import { and, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireOrg } from "@nexora/auth/server";
import { db, growthIntegrations } from "@nexora/database";
import { getIntegrationDefinition } from "@nexora/integrations";
import { logEvent } from "@nexora/telemetry";

export async function listGrowthIntegrations() {
  const { orgId } = await requireOrg();
  const rows = await db
    .select({
      id: growthIntegrations.id,
      provider: growthIntegrations.provider,
      displayName: growthIntegrations.displayName,
      status: growthIntegrations.status,
      externalAccountId: growthIntegrations.externalAccountId,
      grantedScopes: growthIntegrations.grantedScopes,
      connectedAt: growthIntegrations.connectedAt,
      lastVerifiedAt: growthIntegrations.lastVerifiedAt,
      lastErrorCode: growthIntegrations.lastErrorCode,
      updatedAt: growthIntegrations.updatedAt,
    })
    .from(growthIntegrations)
    .where(eq(growthIntegrations.orgId, orgId))
    .orderBy(desc(growthIntegrations.updatedAt));

  return rows.map((row) => ({
    ...row,
    connectedAt: row.connectedAt?.toISOString() ?? null,
    lastVerifiedAt: row.lastVerifiedAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

/**
 * Records an organisation-scoped setup request only. It deliberately does not
 * accept credentials, OAuth codes, callback URLs or provider configuration.
 */
export async function requestGrowthIntegrationSetup(formData: FormData) {
  const { orgId, userId } = await requireOrg();
  const provider = String(formData.get("provider") ?? "").trim();
  const definition = getIntegrationDefinition(provider);
  if (!definition) throw new Error("Unsupported integration provider");

  const integrationId = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: growthIntegrations.id, status: growthIntegrations.status })
      .from(growthIntegrations)
      .where(
        and(
          eq(growthIntegrations.orgId, orgId),
          eq(growthIntegrations.provider, definition.provider),
          eq(growthIntegrations.connectionKey, "default"),
        ),
      )
      .limit(1);

    if (!existing) {
      const [created] = await tx
        .insert(growthIntegrations)
        .values({
          orgId,
          provider: definition.provider,
          connectionKey: "default",
          displayName: definition.displayName,
          status: "pending",
        })
        .onConflictDoNothing()
        .returning({ id: growthIntegrations.id });

      if (created) return created.id;

      const [raced] = await tx
        .select({ id: growthIntegrations.id, status: growthIntegrations.status })
        .from(growthIntegrations)
        .where(
          and(
            eq(growthIntegrations.orgId, orgId),
            eq(growthIntegrations.provider, definition.provider),
            eq(growthIntegrations.connectionKey, "default"),
          ),
        )
        .limit(1);
      if (!raced) throw new Error("Integration setup request could not be created");
      if (raced.status === "connected" || raced.status === "pending") return raced.id;

      await tx
        .update(growthIntegrations)
        .set({ status: "pending", lastErrorCode: null, updatedAt: new Date() })
        .where(and(eq(growthIntegrations.id, raced.id), eq(growthIntegrations.orgId, orgId)));
      return raced.id;
    }

    if (existing.status !== "connected" && existing.status !== "pending") {
      await tx
        .update(growthIntegrations)
        .set({ status: "pending", lastErrorCode: null, updatedAt: new Date() })
        .where(and(eq(growthIntegrations.id, existing.id), eq(growthIntegrations.orgId, orgId)));
    }

    return existing.id;
  });

  await logEvent({
    orgId,
    actorId: userId,
    action: "console.growth.integration.setup_requested",
    resourceType: "growth_integration",
    resourceId: integrationId,
    metadata: { provider: definition.provider },
  });

  revalidatePath("/growth");
  revalidatePath("/growth/integrations");
  return integrationId;
}
