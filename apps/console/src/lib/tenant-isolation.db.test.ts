import crypto from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getOrgPlan,
  getOrgSubscription,
  getOrgSubscriptions,
  purgeOrganizationData,
} from "@nexora/billing";
import {
  apiKeys,
  authenticateApiKey,
  db,
  growthReportSnapshots,
  subscriptions,
} from "@nexora/database";
import { countOrgEvents, listOrgEvents, logEvent } from "@nexora/telemetry";

const session = vi.hoisted(() => ({ orgId: "org_isolation_a" }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@nexora/auth/server", () => ({
  requireOrg: async () => ({
    userId: "user_isolation",
    orgId: session.orgId,
    orgRole: "org:admin",
  }),
}));

import { createApiKey, listApiKeys, revokeApiKey } from "../app/api-keys/actions";
import { GET as exportReport } from "../app/growth/reports/[id]/export/route";

/**
 * The automated cross-organisation check that the public security pages describe: organisation A,
 * through the code the platform really uses, must never see or change organisation B's events, API
 * keys, subscriptions or reports. Runs against a migrated Postgres in CI (see worker.db.test.ts).
 */
const A = "org_isolation_a";
const B = "org_isolation_b";

async function clean() {
  // The made-up subscription goes first: purging an organisation would try to cancel it in Stripe.
  await db.delete(subscriptions).where(inArray(subscriptions.orgId, [A, B]));
  for (const orgId of [A, B]) await purgeOrganizationData(orgId);
}

const as = <T>(orgId: string, run: () => Promise<T>) => {
  session.orgId = orgId;
  return run();
};
const newKey = (name: string) => {
  const form = new FormData();
  form.set("name", name);
  return createApiKey(form);
};
const bearer = (key: string) =>
  new Request("https://api.example.test", { headers: { authorization: `Bearer ${key}` } });

describe.skipIf(!process.env.GROWTH_TEST_DATABASE)("Tenant isolation on Postgres", () => {
  beforeEach(clean);
  afterAll(clean);

  it("shows an organisation only its own audit events, and counts only those", async () => {
    await logEvent({ orgId: A, actorId: "a", action: "isolation.test" });
    await logEvent({ orgId: B, actorId: "b", action: "isolation.test" });
    await logEvent({ orgId: B, actorId: "b", action: "isolation.test" });
    expect((await listOrgEvents(A)).map((e) => e.orgId)).toEqual([A]);
    expect(await countOrgEvents(A, "isolation.test", new Date(0))).toBe(1);
    expect(await countOrgEvents(B, "isolation.test", new Date(0))).toBe(2);
  });

  it("lists only an organisation's own API keys and refuses to revoke another's", async () => {
    const a = await as(A, () => newKey("key of A"));
    const b = await as(B, () => newKey("key of B"));
    expect((await as(A, listApiKeys)).map((k) => k.id)).toEqual([a.id]);

    await as(A, () => revokeApiKey(b.id));
    const [untouched] = await db.select().from(apiKeys).where(eq(apiKeys.id, b.id));
    expect(untouched?.revokedAt).toBeNull();
    // The attempt changed nothing, so A's audit trail must not claim a revocation.
    expect(await countOrgEvents(A, "console.api_key.revoked", new Date(0))).toBe(0);

    await as(B, () => revokeApiKey(b.id));
    expect((await authenticateApiKey(bearer(b.key))).ok).toBe(false);
  });

  it("authenticates a key as the organisation that owns it, whatever else the request says", async () => {
    const b = await as(B, () => newKey("key of B"));
    session.orgId = A;
    const result = await authenticateApiKey(bearer(b.key));
    expect(result.ok && result.key.orgId).toBe(B);
    const [row] = await db.select().from(apiKeys).where(eq(apiKeys.id, b.id));
    expect(row?.keyHash).toBe(crypto.createHash("sha256").update(b.key).digest("hex"));
    expect(JSON.stringify(row)).not.toContain(b.key);
  });

  it("gives an organisation no benefit from another's subscription", async () => {
    await db.insert(subscriptions).values({
      orgId: B,
      product: "cspm",
      planId: "pro",
      status: "active",
      stripeSubscriptionId: "sub_isolation_b",
      stripeCustomerId: "cus_isolation_b",
    });
    expect(await getOrgSubscriptions(A)).toEqual([]);
    expect(await getOrgSubscription(A, "cspm")).toBeNull();
    expect((await getOrgPlan(A, "cspm")).id).not.toBe("pro");
    expect((await getOrgPlan(B, "cspm")).id).toBe("pro");
  });

  it("answers 404 for another organisation's report, exactly as for one that does not exist", async () => {
    const [report] = await db
      .insert(growthReportSnapshots)
      .values({
        orgId: B,
        title: "B only",
        reportType: "custom",
        periodStart: new Date("2026-12-01T00:00:00Z"),
        periodEnd: new Date("2026-12-08T00:00:00Z"),
        snapshot: {},
        createdBy: "b",
      })
      .returning({ id: growthReportSnapshots.id });
    const get = (id: string) =>
      exportReport(new Request(`https://console.example.test/x?format=json`), {
        params: Promise.resolve({ id }),
      });
    const foreign = await as(A, () => get(report!.id));
    const missing = await as(A, () => get(crypto.randomUUID()));
    expect([foreign.status, missing.status]).toEqual([404, 404]);
    expect(await foreign.text()).toBe(await missing.text());
    expect((await as(B, () => get(report!.id))).status).toBe(200);
  });
});
