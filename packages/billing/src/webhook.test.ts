import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const inserted: unknown[] = [];
const updated: { values: unknown; orgId: string; product: string }[] = [];
let existingRows: {
  orgId: string;
  product: string;
  status?: string;
  stripeSubscriptionId?: string;
}[] = [];
// Plan pushes go out through the real `product-sync.ts`; only `fetch` is faked,
// so each test sees exactly what an app would receive.
let pushStatus = 200;
const pushes: { url: string; body: Record<string, unknown> }[] = [];
const fetchMock = vi.fn(async (url: string | URL, init?: RequestInit) => {
  pushes.push({ url: String(url), body: JSON.parse(String(init?.body)) });
  return new Response(null, { status: pushStatus });
});
/** What each app was told, as `{ org, plan }` (and `asOf` when asked). */
function pushed(product: string, withAsOf = false) {
  return pushes
    .filter((p) => p.body.product === product)
    .map((p) => ({
      org: p.body.clerk_org_id,
      plan: p.body.plan_id,
      ...(withAsOf ? { asOf: p.body.as_of } : {}),
    }));
}

const logEvent = vi.fn(async (_event: Record<string, unknown>) => {});
vi.mock("@nexora/telemetry", () => ({
  logEvent: (event: Record<string, unknown>) => logEvent(event),
}));

vi.mock("@nexora/database", () => ({
  subscriptions: {
    orgId: "orgId",
    product: "product",
    status: "status",
    stripeSubscriptionId: "stripeSubscriptionId",
  },
  db: {
    select: () => ({
      from: () => ({
        where: (cond: { orgId?: string; product?: string; stripeSubscriptionId?: string }) => {
          const rows = existingRows
            .map((r) => ({
              id: "existing-row",
              status: "active",
              stripeSubscriptionId: "sub_test123",
              ...r,
            }))
            .filter(
              (r) =>
                r.orgId === cond.orgId &&
                (cond.product === undefined || r.product === cond.product) &&
                (cond.stripeSubscriptionId === undefined ||
                  r.stripeSubscriptionId === cond.stripeSubscriptionId),
            );
          return Object.assign(Promise.resolve(rows), {
            limit: () => Promise.resolve(rows.slice(0, 1)),
          });
        },
      }),
    }),
    update: () => ({
      set: (values: unknown) => ({
        where: (cond: { orgId: string; product: string }) => {
          const row = existingRows.find(
            (r) => r.orgId === cond.orgId && r.product === cond.product,
          );
          if (row) Object.assign(row, values);
          updated.push({ values, orgId: cond.orgId, product: cond.product });
          return Promise.resolve();
        },
      }),
    }),
    insert: () => ({
      values: (values: unknown) => {
        inserted.push(values);
        return Promise.resolve();
      },
    }),
  },
}));

// eq/and just need to hand the field/value pairs through to the fake `where`
// above, not build real SQL — the mock db never sees a real query.
vi.mock("drizzle-orm", () => ({
  eq: (field: string, value: string) => ({ [field]: value }),
  and: (...conds: Record<string, string>[]) => Object.assign({}, ...conds),
}));

// A small, fixed fake catalog instead of the real env-configured one — the
// real plans.ts reads Stripe price ids from process.env, which isn't set in
// this test environment, so testing against it directly would be fragile.
vi.mock("./plans", () => {
  const PLANS = [
    {
      id: "pro",
      product: "sentinel",
      stripePriceIds: { month: "price_sentinel_pro", year: "price_sentinel_pro_yearly" },
    },
    {
      id: "business",
      product: "cspm",
      stripePriceIds: { month: "price_cspm_business", year: "price_cspm_business_yearly" },
    },
    {
      id: "scale",
      product: "sentinel",
      stripePriceIds: { month: "price_sentinel_scale", year: "price_sentinel_scale_yearly" },
    },
    {
      id: "pro",
      product: "gateway",
      stripePriceIds: { month: "price_gateway_pro", year: "price_gateway_pro_yearly" },
    },
    {
      id: "pro",
      product: "vigilo",
      stripePriceIds: { month: "price_vigilo_pro", year: "price_vigilo_pro_yearly" },
    },
    {
      id: "business",
      product: "neurawall",
      stripePriceIds: {
        month: "price_neurawall_business",
        year: "price_neurawall_business_yearly",
      },
    },
    { id: "pro", product: "codereviewer", stripePriceIds: { month: "price_cr_pro", year: null } },
    { id: "team", product: "codereviewer", stripePriceIds: { month: "price_cr_team", year: null } },
    {
      id: "team",
      product: "omniflow",
      stripePriceIds: { month: "price_omniflow_team", year: null },
    },
  ];
  return {
    PLANS,
    DEFAULT_TIER: "free",
    PRODUCT_IDS: ["sentinel", "cspm", "gateway", "vigilo", "neurawall", "codereviewer", "omniflow"],
    // Every fake product's top plan is its last listed one, as in the real catalog.
    PLAN_CATALOG: { vigilo: [{ id: "free" }, { id: "pro" }] },
    getPlan: (product: string, tier: string) =>
      PLANS.find((p) => p.product === product && p.id === tier) ?? {
        id: "free",
        product,
        limits: {},
      },
  };
});

import { applySubscriptionEvent } from "./webhook";

function fakeSubscriptionEvent(
  type: string,
  orgId: string | undefined,
  items: { priceId: string; currentPeriodEnd?: number }[],
  status = "active",
) {
  return {
    type,
    created: 1_700_000_123,
    data: {
      object: {
        id: "sub_test123",
        status,
        customer: "cus_test123",
        metadata: orgId ? { orgId } : {},
        items: {
          data: items.map((item, i) => ({
            price: { id: item.priceId },
            current_period_end: item.currentPeriodEnd ?? 1_700_000_000 + i,
          })),
        },
      },
    },
  } as unknown as Parameters<typeof applySubscriptionEvent>[0];
}

describe("applySubscriptionEvent", () => {
  beforeEach(() => {
    inserted.length = 0;
    updated.length = 0;
    existingRows = [];
    logEvent.mockClear();
    fetchMock.mockClear();
    pushes.length = 0;
    pushStatus = 200;
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("NEXORA_COMPLIMENTARY_ORG_IDS", "");
    // Vigilo and CodeReviewer are wired; NeuraWall is pull-only (no secret, no URL).
    vi.stubEnv("VIGILO_SYNC_SECRET", "vigilo-secret");
    vi.stubEnv("CODEREVIEWER_SYNC_SECRET", "codereviewer-secret");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("writes one row per item for a multi-product bundle subscription", async () => {
    const event = fakeSubscriptionEvent("customer.subscription.created", "org_bundle", [
      { priceId: "price_sentinel_pro" },
      { priceId: "price_cspm_business" },
    ]);

    await applySubscriptionEvent(event);

    expect(inserted).toHaveLength(2);
    expect(inserted).toContainEqual(
      expect.objectContaining({ orgId: "org_bundle", product: "sentinel", planId: "pro" }),
    );
    expect(inserted).toContainEqual(
      expect.objectContaining({ orgId: "org_bundle", product: "cspm", planId: "business" }),
    );
  });

  it("updates each product's existing row independently rather than inserting", async () => {
    existingRows = [
      { orgId: "org_bundle", product: "sentinel" },
      { orgId: "org_bundle", product: "cspm" },
    ];

    const event = fakeSubscriptionEvent("customer.subscription.updated", "org_bundle", [
      { priceId: "price_sentinel_scale" },
      { priceId: "price_not_a_real_price" }, // an item whose price this account doesn't recognise
    ]);

    await applySubscriptionEvent(event);

    expect(inserted).toHaveLength(0);
    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({ orgId: "org_bundle", product: "sentinel" });
    expect(updated[0]!.values).toMatchObject({ planId: "scale" });
  });

  it("ignores an event with no orgId (e.g. Vigilo's shared use of the same Stripe account)", async () => {
    const event = fakeSubscriptionEvent("customer.subscription.created", undefined, [
      { priceId: "price_gateway_pro" },
    ]);

    await applySubscriptionEvent(event);

    expect(inserted).toHaveLength(0);
    expect(updated).toHaveLength(0);
  });

  it("does not resurrect a deleted org's row for a product with no existing row", async () => {
    const event = fakeSubscriptionEvent("customer.subscription.deleted", "org_purged", [
      { priceId: "price_gateway_pro" },
    ]);

    await applySubscriptionEvent(event);

    expect(inserted).toHaveLength(0);
  });

  it("ignores a price id that doesn't belong to any billed product", async () => {
    const event = fakeSubscriptionEvent("customer.subscription.created", "org_x", [
      { priceId: "price_unrelated_vigilo_price" },
    ]);

    await applySubscriptionEvent(event);

    expect(inserted).toHaveLength(0);
    expect(updated).toHaveLength(0);
  });

  it("marks a product taken off a bundle subscription as canceled", async () => {
    existingRows = [
      { orgId: "org_bundle", product: "sentinel" },
      { orgId: "org_bundle", product: "cspm" },
    ];

    const event = fakeSubscriptionEvent("customer.subscription.updated", "org_bundle", [
      { priceId: "price_sentinel_pro" },
    ]);

    await applySubscriptionEvent(event);

    expect(updated).toHaveLength(2);
    expect(updated[0]).toMatchObject({ product: "sentinel", values: { status: "active" } });
    expect(updated[1]).toMatchObject({ product: "cspm", values: { status: "canceled" } });
  });

  it("leaves a product alone that another subscription bills", async () => {
    existingRows = [
      { orgId: "org_bundle", product: "sentinel" },
      { orgId: "org_bundle", product: "cspm", stripeSubscriptionId: "sub_other" },
    ];

    const event = fakeSubscriptionEvent("customer.subscription.updated", "org_bundle", [
      { priceId: "price_sentinel_pro" },
    ]);

    await applySubscriptionEvent(event);

    expect(updated.map((u) => u.product)).toEqual(["sentinel"]);
  });

  it("does not let an old subscription's late deletion downgrade a resubscribed product", async () => {
    existingRows = [
      { orgId: "org_x", product: "sentinel", status: "active", stripeSubscriptionId: "sub_new" },
    ];

    const event = fakeSubscriptionEvent(
      "customer.subscription.deleted",
      "org_x",
      [{ priceId: "price_sentinel_pro" }],
      "canceled",
    );

    await applySubscriptionEvent(event);

    expect(updated).toHaveLength(0);
    expect(inserted).toHaveLength(0);
  });

  it("still applies a deletion of the subscription the row follows", async () => {
    existingRows = [{ orgId: "org_x", product: "sentinel", status: "active" }];

    const event = fakeSubscriptionEvent(
      "customer.subscription.deleted",
      "org_x",
      [{ priceId: "price_sentinel_pro" }],
      "canceled",
    );

    await applySubscriptionEvent(event);

    expect(updated).toHaveLength(1);
    expect(updated[0]!.values).toMatchObject({ status: "canceled" });
  });

  it("tells Vigilo Free when it is taken off a subscription", async () => {
    existingRows = [
      { orgId: "org_v", product: "sentinel" },
      { orgId: "org_v", product: "vigilo" },
    ];

    const event = fakeSubscriptionEvent("customer.subscription.updated", "org_v", [
      { priceId: "price_sentinel_pro" },
    ]);

    await applySubscriptionEvent(event);

    expect(pushed("vigilo")).toEqual([{ org: "org_v", plan: "free" }]);
  });

  describe("NeuraWall (Core owns the subscription of a linked installation)", () => {
    it("records the plan per organisation and pushes nothing: the installation pulls it", async () => {
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.created", "org_acme", [
          { priceId: "price_neurawall_business", currentPeriodEnd: 1_793_000_000 },
        ]),
      );
      expect(inserted).toEqual([
        expect.objectContaining({
          orgId: "org_acme",
          product: "neurawall",
          planId: "business",
          status: "active",
          currentPeriodEnd: new Date(1_793_000_000 * 1000),
        }),
      ]);
      expect(pushes).toHaveLength(0);
    });

    it("follows the subscription's status, so a lapsed payment is visible to the entitlement", async () => {
      existingRows = [{ orgId: "org_acme", product: "neurawall" }];
      await applySubscriptionEvent(
        fakeSubscriptionEvent(
          "customer.subscription.updated",
          "org_acme",
          [{ priceId: "price_neurawall_business" }],
          "past_due",
        ),
      );
      expect(updated[0]!.values).toMatchObject({ planId: "business", status: "past_due" });
    });

    it("ignores a NeuraWall installation's own subscription on the shared Stripe account", async () => {
      // NeuraWall's own checkout tags subscriptions `neurawall_installation`, never `orgId`.
      const own = fakeSubscriptionEvent("customer.subscription.created", undefined, [
        { priceId: "price_neurawall_business" },
      ]);
      (own.data.object as unknown as { metadata: Record<string, string> }).metadata = {
        neurawall_installation: "nwi_abc123",
      };
      await applySubscriptionEvent(own);
      expect(inserted).toHaveLength(0);
      expect(updated).toHaveLength(0);
    });

    it("does not resurrect a purged organisation's NeuraWall row on deletion", async () => {
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.deleted", "org_purged", [
          { priceId: "price_neurawall_business" },
        ]),
      );
      expect(inserted).toHaveLength(0);
    });
  });

  describe("Vigilo (Core owns the subscription, Vigilo is told the plan)", () => {
    it("records the subscription and syncs Pro while it is active", async () => {
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.created", "org_v", [
          { priceId: "price_vigilo_pro" },
        ]),
      );

      expect(inserted).toContainEqual(
        expect.objectContaining({ orgId: "org_v", product: "vigilo", planId: "pro" }),
      );
      expect(pushed("vigilo")).toEqual([{ org: "org_v", plan: "pro" }]);
    });

    it("syncs Free when the subscription stops being active", async () => {
      existingRows = [{ orgId: "org_v", product: "vigilo" }];
      await applySubscriptionEvent(
        fakeSubscriptionEvent(
          "customer.subscription.updated",
          "org_v",
          [{ priceId: "price_vigilo_pro" }],
          "past_due",
        ),
      );
      expect(pushed("vigilo")).toEqual([{ org: "org_v", plan: "free" }]);
    });

    it("syncs Free on deletion, without re-inserting a purged organisation", async () => {
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.deleted", "org_purged", [
          { priceId: "price_vigilo_pro" },
        ]),
      );
      expect(inserted).toHaveLength(0);
      expect(pushed("vigilo")).toEqual([{ org: "org_purged", plan: "free" }]);
    });

    it("leaves an audit event for each completed sync, and none when sync is switched off", async () => {
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.created", "org_v", [
          { priceId: "price_vigilo_pro" },
        ]),
      );
      expect(logEvent).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          orgId: "org_v",
          action: "billing.vigilo_sync.completed",
          outcome: "success",
          metadata: { planId: "pro" },
        }),
      );

      logEvent.mockClear();
      vi.stubEnv("VIGILO_SYNC_SECRET", "");
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.updated", "org_v", [
          { priceId: "price_vigilo_pro" },
        ]),
      );
      expect(logEvent).not.toHaveBeenCalled();
    });

    it("records a failed sync before failing the webhook", async () => {
      pushStatus = 503;
      await expect(
        applySubscriptionEvent(
          fakeSubscriptionEvent("customer.subscription.created", "org_v", [
            { priceId: "price_vigilo_pro" },
          ]),
        ),
      ).rejects.toThrow("HTTP 503");
      expect(logEvent).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          outcome: "failure",
          metadata: { planId: "pro", error: "vigilo plan sync failed with HTTP 503" },
        }),
      );
    });

    it("does not touch Vigilo for any other product", async () => {
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.created", "org_s", [
          { priceId: "price_sentinel_pro" },
        ]),
      );
      expect(pushed("vigilo")).toEqual([]);
    });

    it("fails the webhook if the sync fails, after the subscription is already saved", async () => {
      pushStatus = 502;
      await expect(
        applySubscriptionEvent(
          fakeSubscriptionEvent("customer.subscription.created", "org_v", [
            { priceId: "price_vigilo_pro" },
          ]),
        ),
      ).rejects.toThrow("HTTP 502");
      expect(inserted).toHaveLength(1);
    });
  });

  describe("CodeReviewer (Core owns the subscription, CodeReviewer is told the plan)", () => {
    it("records the subscription and syncs the tier, stamped with the push time", async () => {
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.created", "org_c", [
          { priceId: "price_cr_team" },
        ]),
      );
      expect(inserted).toContainEqual(
        expect.objectContaining({ orgId: "org_c", product: "codereviewer", planId: "team" }),
      );
      expect(pushed("codereviewer", true)).toEqual([
        { org: "org_c", plan: "team", asOf: expect.any(Number) },
      ]);
      expect(pushed("vigilo")).toEqual([]);
      expect(logEvent).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          action: "billing.codereviewer_sync.completed",
          outcome: "success",
          metadata: { planId: "team" },
        }),
      );
    });

    it("syncs Free while a payment is past due, and on deletion", async () => {
      existingRows = [{ orgId: "org_c", product: "codereviewer" }];
      await applySubscriptionEvent(
        fakeSubscriptionEvent(
          "customer.subscription.updated",
          "org_c",
          [{ priceId: "price_cr_pro" }],
          "past_due",
        ),
      );
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.deleted", "org_c", [
          { priceId: "price_cr_pro" },
        ]),
      );
      expect(pushed("codereviewer").map((p) => p.plan)).toEqual(["free", "free"]);
    });

    it("ignores CodeReviewer's own subscriptions (tagged accountId, never orgId)", async () => {
      const own = fakeSubscriptionEvent("customer.subscription.created", undefined, [
        { priceId: "price_cr_pro" },
      ]);
      (own.data.object as unknown as { metadata: Record<string, string> }).metadata = {
        accountId: "6f1c1f9e-0000-4000-8000-000000000000",
      };
      await applySubscriptionEvent(own);
      expect(inserted).toHaveLength(0);
      expect(pushes).toHaveLength(0);
    });

    it("records a failed sync and fails the webhook so Stripe redelivers", async () => {
      pushStatus = 503;
      await expect(
        applySubscriptionEvent(
          fakeSubscriptionEvent("customer.subscription.created", "org_c", [
            { priceId: "price_cr_pro" },
          ]),
        ),
      ).rejects.toThrow(/503/);
      expect(logEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "billing.codereviewer_sync.completed",
          outcome: "failure",
        }),
      );
    });
  });
  describe("every product goes through one push", () => {
    it("pushes a wired product's plan to its app, signed, stamped with the push time", async () => {
      vi.stubEnv("OMNIFLOW_SYNC_SECRET", "omniflow-secret");
      vi.stubEnv("OMNIFLOW_SYNC_URL", "https://omniflow.example/api/internal/org-plan");
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.created", "org_o", [
          { priceId: "price_omniflow_team", currentPeriodEnd: 1_800_000_000 },
        ]),
      );
      expect(pushes).toHaveLength(1);
      expect(pushes[0]!.url).toBe("https://omniflow.example/api/internal/org-plan");
      expect(pushes[0]!.body).toEqual({
        clerk_org_id: "org_o",
        product: "omniflow",
        plan_id: "team",
        as_of: expect.any(Number),
        current_period_end: 1_800_000_000,
        complimentary: false,
      });
      const init = fetchMock.mock.calls[0]![1]!;
      const headers = init.headers as Record<string, string>;
      expect(headers["X-Nexora-Signature"]).toBe(
        createHmac("sha256", "omniflow-secret")
          .update(`${headers["X-Nexora-Timestamp"]}.${String(init.body)}`)
          .digest("hex"),
      );
    });

    it("tells a complimentary organisation's app the top plan whatever the event says", async () => {
      vi.stubEnv("NEXORA_COMPLIMENTARY_ORG_IDS", "org_v");
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.deleted", "org_v", [
          { priceId: "price_vigilo_pro" },
        ]),
      );
      expect(pushes[0]!.body).toMatchObject({ plan_id: "pro", complimentary: true });
    });
  });
});
