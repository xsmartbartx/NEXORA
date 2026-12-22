"use server";

import crypto from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireOrg } from "@nexora/auth/server";
import { apiKeys, db, NEURAWALL_LINK_SCOPE, PRISM_LINK_SCOPE } from "@nexora/database";
import { logEventWithExecutor } from "@nexora/telemetry";

/**
 * §6.4: hashed at rest, plaintext shown exactly once. SHA-256 (unsalted) is
 * appropriate here — unlike a password, this secret is 24 random bytes of
 * entropy generated server-side, so there is nothing a rainbow table or
 * per-user salt would protect against that the entropy itself doesn't
 * already cover.
 */
function generateApiKey() {
  const secret = crypto.randomBytes(24).toString("base64url");
  const key = `nx_live_${secret}`;
  const keyPrefix = `${key.slice(0, 12)}…`;
  const keyHash = crypto.createHash("sha256").update(key).digest("hex");
  return { key, keyPrefix, keyHash };
}

/**
 * A key acts for the whole organisation and outlives the membership of whoever made it, so only
 * organisation admins create and revoke keys. Checked here because a server action can be called
 * without the page.
 */
function requireKeyAdmin(orgRole: string | null | undefined): void {
  if (orgRole !== "org:admin") {
    throw new Error("Only organisation admins can manage API keys.");
  }
}

export interface ApiKeySummary {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  scopes: string[];
}

export async function listApiKeys(): Promise<ApiKeySummary[]> {
  const { orgId } = await requireOrg();
  const rows = await db
    .select()
    .from(apiKeys)
    .where(eq(apiKeys.orgId, orgId))
    .orderBy(desc(apiKeys.createdAt));

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    keyPrefix: row.keyPrefix,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    scopes: row.scopes,
  }));
}

export async function createApiKey(
  formData: FormData,
): Promise<{ id: string; key: string; keyPrefix: string; name: string; scopes: string[] }> {
  const { userId, orgId, orgRole } = await requireOrg();
  requireKeyAdmin(orgRole);
  const name = String(formData.get("name") ?? "").trim();
  if (!name) throw new Error("Name is required");
  if (name.length > 100) throw new Error("Name is too long (100 characters at most)");

  // Scopes link a self-hosted product (a NeuraWall installation, a Prism instance) to this
  // organisation; a key made without one cannot read that product's plan (least privilege, §6.4).
  const scopes = [
    ...(formData.get("neurawall_link") === "on" ? [NEURAWALL_LINK_SCOPE] : []),
    ...(formData.get("prism_link") === "on" ? [PRISM_LINK_SCOPE] : []),
  ];
  const { key, keyPrefix, keyHash } = generateApiKey();

  // One transaction with the audit event: a key never exists, or stops working, without its record.
  const inserted = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(apiKeys)
      .values({ orgId, name, keyPrefix, keyHash, scopes, createdBy: userId })
      .returning({ id: apiKeys.id });
    if (!row) throw new Error("Failed to create key");
    await logEventWithExecutor(
      {
        orgId,
        actorId: userId,
        action: "console.api_key.created",
        resourceType: "api_key",
        resourceId: row.id,
        metadata: { scopes },
      },
      tx,
    );
    return row;
  });

  revalidatePath("/api-keys");
  return { id: inserted.id, key, keyPrefix, name, scopes };
}

export async function revokeApiKey(keyId: string): Promise<void> {
  const { userId, orgId, orgRole } = await requireOrg();
  requireKeyAdmin(orgRole);

  await db.transaction(async (tx) => {
    const revoked = await tx
      .update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(and(eq(apiKeys.id, keyId), eq(apiKeys.orgId, orgId), isNull(apiKeys.revokedAt)))
      .returning({ id: apiKeys.id });
    // Already revoked, or not this organisation's key: nothing changed, so the audit trail says nothing.
    if (revoked.length === 0) return;
    await logEventWithExecutor(
      {
        orgId,
        actorId: userId,
        action: "console.api_key.revoked",
        resourceType: "api_key",
        resourceId: keyId,
      },
      tx,
    );
  });

  revalidatePath("/api-keys");
}
