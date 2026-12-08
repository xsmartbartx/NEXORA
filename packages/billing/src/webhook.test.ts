import { beforeEach, describe, expect, it, vi } from "vitest";

const inserted: unknown[] = [];
const revenueInserted: unknown[] = [];
const adjustmentInserted: unknown[] = [];
const revenueRows: Record<string, string>[] = [];
let revenueConflict = false;
const updated: { values: unknown; orgId: string; product: string }[] = [];
let existingRows: Record<string, string>[] = [];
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
    stripeSubscriptionId: "stripeSubscriptionId",
  },
  growthRevenueEvents: {
    id: "growthRevenueEvents",
    stripeInvoiceId: "stripeInvoiceId",
    currency: "currency",
  },
  growthRevenueAdjustments: { id: "growthRevenueAdjustments" },
  growthRevenueRefundStatusEvents: { id: "growthRevenueRefundStatusEvents" },
  db: {
    execute: () => Promise.resolve(),
    select: () => ({
      from: () => ({
        where: (cond: Record<string, string>) => ({
          limit: () => {
            const rows = Object.keys(cond).includes("stripeInvoiceId") ? revenueRows : existingRows;
            const row = rows.find((candidate) =>
              Object.entries(cond).every(([key, value]) => candidate[key] === value),
            );
            return Promise.resolve(row ? [{ ...row, id: "existing-row" }] : []);
          },
        }),
      }),
    }),
    update: () => ({
      set: (values: unknown) => ({
        where: (cond: { orgId: string; product: string }) => {
          updated.push({ values, orgId: cond.orgId, product: cond.product });
          return Promise.resolve();
        },
      }),
    }),
    insert: (table: { id?: string }) => ({
      values: (values: unknown) => {
        if (table.id === "growthRevenueRefundStatusEvents") {
          return {
            onConflictDoNothing: () => ({
              returning: () => Promise.resolve([{ id: "refund-status-event-id" }]),
            }),
          };
        }
        if (table.id === "growthRevenueAdjustments") {
          return {
            onConflictDoNothing: () => ({
              returning: () => {
                adjustmentInserted.push(values);
                return Promise.resolve([{ id: "adjustment-event-id" }]);
              },
            }),
          };
        }
        if (table.id === "growthRevenueEvents") {
          return {
            onConflictDoNothing: () => ({
              returning: () => {
                if (revenueConflict) return Promise.resolve([]);
                revenueInserted.push(values);
                return Promise.resolve([{ id: "revenue-event-id" }]);
              },
            }),
          };
        }
        inserted.push(values);
        return Promise.resolve();
      },
    }),
  },
}));

// eq/and just need to hand the field/value pairs through to the fake `where`
// above, not build real SQL — the mock db never sees a real query.
vi.mock("drizzle-orm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("drizzle-orm")>();
  return {
    ...actual,
    eq: (field: string, value: string) => ({ [field]: value }),
    and: (...conds: Record<string, string>[]) => Object.assign({}, ...conds),
  };
});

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
    revenueInserted.length = 0;
    adjustmentInserted.length = 0;
    revenueRows.length = 0;
    revenueConflict = false;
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

function fakeInvoicePaidEvent(input: {
  orgId?: string;
  customerId?: string;
  subscriptionId?: string;
  invoiceId?: string;
}) {
  return {
    id: "evt_invoice_paid_123",
    type: "invoice.paid",
    created: 1_700_000_123,
    data: {
      object: {
        id: input.invoiceId ?? "in_paid_123",
        customer: input.customerId ?? "cus_test123",
        subscription: input.subscriptionId ?? "sub_test123",
        amount_paid: 4990,
        currency: "usd",
        billing_reason: "subscription_cycle",
        created: 1_700_000_000,
        status_transitions: { paid_at: 1_700_000_100 },
        parent: input.orgId ? { subscription_details: { metadata: { orgId: input.orgId } } } : null,
      },
    },
  } as unknown as Parameters<typeof applySubscriptionEvent>[0];
}

describe("invoice.paid revenue ingestion", () => {
  beforeEach(() => {
    revenueInserted.length = 0;
    revenueConflict = false;
    existingRows = [];
    logEvent.mockClear();
  });

  it("records verified invoice facts against the owning organisation", async () => {
    existingRows = [
      {
        orgId: "org_revenue",
        product: "sentinel",
        stripeSubscriptionId: "sub_test123",
        stripeCustomerId: "cus_test123",
      },
    ];

    await applySubscriptionEvent(fakeInvoicePaidEvent({}));

    expect(revenueInserted).toEqual([
      expect.objectContaining({
        orgId: "org_revenue",
        stripeEventId: "evt_invoice_paid_123",
        stripeInvoiceId: "in_paid_123",
        stripeSubscriptionId: "sub_test123",
        stripeCustomerId: "cus_test123",
        amountPaidMinor: 4990,
        currency: "usd",
        billingReason: "subscription_cycle",
        invoiceCreatedAt: new Date(1_700_000_000_000),
        paidAt: new Date(1_700_000_100_000),
      }),
    ]);
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        orgId: "org_revenue",
        action: "billing.invoice_paid.recorded",
      }),
    );
  });

  it("retries when invoice delivery precedes the subscription ownership record", async () => {
    await expect(
      applySubscriptionEvent(fakeInvoicePaidEvent({ orgId: "org_early" })),
    ).rejects.toThrow("Stripe subscription mapping is not available yet");
    expect(revenueInserted).toHaveLength(0);
  });

  it("supports the nested subscription reference used by newer Stripe invoice payloads", async () => {
    existingRows = [
      {
        orgId: "org_nested",
        product: "sentinel",
        stripeSubscriptionId: "sub_test123",
        stripeCustomerId: "cus_test123",
      },
    ];
    const event = fakeInvoicePaidEvent({ orgId: "org_nested" });
    const invoice = event.data.object as unknown as Record<string, unknown>;
    invoice.subscription = null;
    invoice.parent = {
      subscription_details: {
        subscription: { id: "sub_test123" },
        metadata: { orgId: "org_nested" },
      },
    };
    await applySubscriptionEvent(event);
    expect(revenueInserted).toHaveLength(1);
    expect(revenueInserted[0]).toMatchObject({ orgId: "org_nested" });
  });

  it("ignores an invoice when the Stripe customer does not match the stored subscription", async () => {
    existingRows = [
      {
        orgId: "org_revenue",
        product: "sentinel",
        stripeSubscriptionId: "sub_test123",
        stripeCustomerId: "cus_other",
      },
    ];
    await applySubscriptionEvent(fakeInvoicePaidEvent({}));
    expect(revenueInserted).toHaveLength(0);
  });

  it("does not duplicate an invoice when Stripe redelivers the paid event", async () => {
    existingRows = [
      {
        orgId: "org_revenue",
        product: "sentinel",
        stripeSubscriptionId: "sub_test123",
        stripeCustomerId: "cus_test123",
      },
    ];
    revenueConflict = true;
    await applySubscriptionEvent(fakeInvoicePaidEvent({}));
    expect(revenueInserted).toHaveLength(0);
  });

  it("ignores unrelated event types and malformed invoice amounts", async () => {
    const unrelated = fakeSubscriptionEvent("invoice.payment_failed", "org_revenue", [
      { priceId: "price_sentinel_pro" },
    ]);
    await applySubscriptionEvent(unrelated);
    const malformed = fakeInvoicePaidEvent({});
    (malformed.data.object as unknown as { amount_paid: number }).amount_paid = -1;
    await applySubscriptionEvent(malformed);
    expect(revenueInserted).toHaveLength(0);
  });
});

describe("revenue adjustment ingestion", () => {
  beforeEach(() => {
    adjustmentInserted.length = 0;
    revenueRows.length = 0;
    logEvent.mockClear();
  });

  it("records each succeeded refund separately against a verified invoice", async () => {
    revenueRows.push({ orgId: "org_refund", currency: "usd", stripeInvoiceId: "in_paid_123" });
    const event = {
      id: "evt_charge_refunded",
      type: "charge.refunded",
      created: 1_700_000_123,
      data: {
        object: {
          id: "ch_123",
          invoice: "in_paid_123",
          currency: "usd",
          refunds: {
            data: [
              {
                id: "re_123",
                amount: 1200,
                currency: "usd",
                status: "succeeded",
                created: 1_700_000_111,
              },
              {
                id: "re_pending",
                amount: 300,
                currency: "usd",
                status: "pending",
                created: 1_700_000_112,
              },
              {
                id: "re_failed",
                amount: 100,
                currency: "usd",
                status: "failed",
                created: 1_700_000_113,
              },
            ],
          },
        },
      },
    } as unknown as Parameters<typeof applySubscriptionEvent>[0];

    await applySubscriptionEvent(event);

    expect(adjustmentInserted).toHaveLength(2);
    expect(adjustmentInserted).toContainEqual(
      expect.objectContaining({
        orgId: "org_refund",
        stripeEventId: "evt_charge_refunded:re_123",
        stripeObjectId: "re_123",
        stripeInvoiceId: "in_paid_123",
        adjustmentType: "refund",
        status: "succeeded",
        amountMinor: 1200,
        currency: "usd",
      }),
    );
  });

  it("records credit notes separately and never treats them as cash refunds", async () => {
    revenueRows.push({ orgId: "org_credit", currency: "eur", stripeInvoiceId: "in_credit_123" });
    const event = {
      id: "evt_credit_note",
      type: "credit_note.created",
      created: 1_700_000_123,
      data: {
        object: {
          id: "cn_123",
          invoice: "in_credit_123",
          total: 2500,
          currency: "eur",
          status: "issued",
          created: 1_700_000_100,
        },
      },
    } as unknown as Parameters<typeof applySubscriptionEvent>[0];

    await applySubscriptionEvent(event);

    expect(adjustmentInserted).toEqual([
      expect.objectContaining({
        orgId: "org_credit",
        stripeEventId: "evt_credit_note:cn_123",
        stripeObjectId: "cn_123",
        adjustmentType: "credit_note",
        status: "issued",
        amountMinor: 2500,
        currency: "eur",
      }),
    ]);
  });

  it("does not infer tenant ownership when the invoice is unknown", async () => {
    const event = {
      id: "evt_orphan_refund",
      type: "credit_note.created",
      created: 1_700_000_123,
      data: {
        object: {
          id: "cn_orphan",
          invoice: "in_not_recorded",
          total: 2500,
          currency: "usd",
          status: "issued",
        },
      },
    } as unknown as Parameters<typeof applySubscriptionEvent>[0];

    await applySubscriptionEvent(event);
    expect(adjustmentInserted).toHaveLength(0);
  });
});
