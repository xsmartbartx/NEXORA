import { beforeEach, describe, expect, it, vi } from "vitest";

const inserted: unknown[] = [];
const updated: { values: unknown; orgId: string; product: string }[] = [];
let existingRows: {
  orgId: string;
  product: string;
  status?: string;
  stripeSubscriptionId?: string;
}[] = [];
const syncVigiloPlan = vi.fn(async (_input: { orgId: string; planId: string }) => "synced");
const syncCodeReviewerPlan = vi.fn(
  async (_input: { orgId: string; planId: string; asOf: number }) => "synced",
);

const logEvent = vi.fn(async (_event: Record<string, unknown>) => {});
vi.mock("@nexora/telemetry", () => ({
  logEvent: (event: Record<string, unknown>) => logEvent(event),
}));

vi.mock("./vigilo-sync", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./vigilo-sync")>()),
  syncVigiloPlan: (input: { orgId: string; planId: string }) => syncVigiloPlan(input),
}));

vi.mock("./codereviewer-sync", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./codereviewer-sync")>()),
  syncCodeReviewerPlan: (input: { orgId: string; planId: string; asOf: number }) =>
    syncCodeReviewerPlan(input),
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
vi.mock("./plans", () => ({
  PLANS: [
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
  ],
}));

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
    syncVigiloPlan.mockClear();
    syncVigiloPlan.mockImplementation(async () => "synced");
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

    expect(syncVigiloPlan).toHaveBeenCalledWith({ orgId: "org_v", planId: "free" });
  });

  describe("NeuraWall (Core owns the subscription of a linked installation)", () => {
    it("records the plan per organisation and tells nobody: the installation pulls it", async () => {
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
      expect(syncVigiloPlan).not.toHaveBeenCalled();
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
      expect(syncVigiloPlan).toHaveBeenCalledExactlyOnceWith({ orgId: "org_v", planId: "pro" });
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
      expect(syncVigiloPlan).toHaveBeenCalledExactlyOnceWith({ orgId: "org_v", planId: "free" });
    });

    it("syncs Free on deletion, without re-inserting a purged organisation", async () => {
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.deleted", "org_purged", [
          { priceId: "price_vigilo_pro" },
        ]),
      );
      expect(inserted).toHaveLength(0);
      expect(syncVigiloPlan).toHaveBeenCalledExactlyOnceWith({
        orgId: "org_purged",
        planId: "free",
      });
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
      syncVigiloPlan.mockImplementationOnce(async () => "skipped");
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.updated", "org_v", [
          { priceId: "price_vigilo_pro" },
        ]),
      );
      expect(logEvent).not.toHaveBeenCalled();
    });

    it("records a failed sync before failing the webhook", async () => {
      syncVigiloPlan.mockRejectedValueOnce(new Error("Vigilo plan sync failed with HTTP 503"));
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
          metadata: { planId: "pro", error: "Vigilo plan sync failed with HTTP 503" },
        }),
      );
    });

    it("does not touch Vigilo for any other product", async () => {
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.created", "org_s", [
          { priceId: "price_sentinel_pro" },
        ]),
      );
      expect(syncVigiloPlan).not.toHaveBeenCalled();
    });

    it("fails the webhook if the sync fails, after the subscription is already saved", async () => {
      syncVigiloPlan.mockRejectedValueOnce(new Error("Vigilo down"));
      await expect(
        applySubscriptionEvent(
          fakeSubscriptionEvent("customer.subscription.created", "org_v", [
            { priceId: "price_vigilo_pro" },
          ]),
        ),
      ).rejects.toThrow("Vigilo down");
      expect(inserted).toHaveLength(1);
    });
  });

  describe("CodeReviewer (Core owns the subscription, CodeReviewer is told the plan)", () => {
    beforeEach(() => syncCodeReviewerPlan.mockClear());

    it("records the subscription and syncs the tier with the event time", async () => {
      await applySubscriptionEvent(
        fakeSubscriptionEvent("customer.subscription.created", "org_c", [
          { priceId: "price_cr_team" },
        ]),
      );
      expect(inserted).toContainEqual(
        expect.objectContaining({ orgId: "org_c", product: "codereviewer", planId: "team" }),
      );
      expect(syncCodeReviewerPlan).toHaveBeenCalledExactlyOnceWith({
        orgId: "org_c",
        planId: "team",
        asOf: 1_700_000_123,
      });
      expect(syncVigiloPlan).not.toHaveBeenCalled();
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
      expect(syncCodeReviewerPlan.mock.calls.map(([input]) => input.planId)).toEqual([
        "free",
        "free",
      ]);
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
      expect(syncCodeReviewerPlan).not.toHaveBeenCalled();
    });

    it("records a failed sync and fails the webhook so Stripe redelivers", async () => {
      syncCodeReviewerPlan.mockRejectedValueOnce(
        new Error("CodeReviewer plan sync failed with HTTP 503"),
      );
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
});
