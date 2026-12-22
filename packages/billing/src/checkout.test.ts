import { beforeEach, describe, expect, it, vi } from "vitest";

const create = vi.fn();

vi.mock("./stripe-client", () => ({
  getStripeClient: () => ({ checkout: { sessions: { create } } }),
}));

import {
  createBundleCheckoutSession,
  createCheckoutSession,
  productsAlreadySubscribed,
} from "./checkout";

const urls = { successUrl: "https://console/ok", cancelUrl: "https://console/cancel" };

describe("createCheckoutSession", () => {
  beforeEach(() => {
    create.mockReset();
    create.mockResolvedValue({ url: "https://checkout.stripe.com/c/pay/cs_1" });
  });

  it("creates a subscription session tagged with the organisation and product", async () => {
    const url = await createCheckoutSession({
      orgId: "org_1",
      product: "sentinel",
      priceId: "price_1",
      ...urls,
    });
    expect(url).toBe("https://checkout.stripe.com/c/pay/cs_1");
    expect(create).toHaveBeenCalledWith({
      mode: "subscription",
      line_items: [{ price: "price_1", quantity: 1 }],
      subscription_data: { metadata: { orgId: "org_1", product: "sentinel" } },
      success_url: urls.successUrl,
      cancel_url: urls.cancelUrl,
    });
  });

  it("keeps the buyer's campaign on the subscription, never over the organisation", async () => {
    await createCheckoutSession({
      orgId: "org_1",
      product: "cspm",
      priceId: "price_2",
      campaign: { utm_source: "linkedin", orgId: "org_other" },
      ...urls,
    });
    expect(create.mock.calls[0]![0].subscription_data.metadata).toEqual({
      utm_source: "linkedin",
      orgId: "org_1",
      product: "cspm",
    });
  });

  it("reuses the organisation's existing Stripe customer", async () => {
    await createCheckoutSession({
      orgId: "org_1",
      product: "cspm",
      priceId: "price_2",
      existingStripeCustomerId: "cus_1",
      ...urls,
    });
    expect(create.mock.calls[0]![0]).toMatchObject({ customer: "cus_1" });
  });

  it("throws when Stripe returns no URL", async () => {
    create.mockResolvedValue({ url: null });
    await expect(
      createCheckoutSession({ orgId: "o", product: "gateway", priceId: "p", ...urls }),
    ).rejects.toThrow(/Checkout Session URL/);
  });
});

describe("createBundleCheckoutSession", () => {
  beforeEach(() => {
    create.mockReset();
    create.mockResolvedValue({ url: "https://checkout.stripe.com/c/pay/cs_2" });
  });

  it("refuses an empty bundle without calling Stripe", async () => {
    await expect(
      createBundleCheckoutSession({ orgId: "org_1", items: [], ...urls }),
    ).rejects.toThrow(/at least one item/);
    expect(create).not.toHaveBeenCalled();
  });

  it("puts every product on one subscription and applies the coupon", async () => {
    await createBundleCheckoutSession({
      orgId: "org_1",
      items: [
        { product: "sentinel", priceId: "price_s" },
        { product: "cspm", priceId: "price_c" },
      ],
      couponId: "bundle_2",
      ...urls,
    });
    expect(create.mock.calls[0]![0]).toEqual({
      mode: "subscription",
      line_items: [
        { price: "price_s", quantity: 1 },
        { price: "price_c", quantity: 1 },
      ],
      subscription_data: { metadata: { orgId: "org_1" } },
      success_url: urls.successUrl,
      cancel_url: urls.cancelUrl,
      discounts: [{ coupon: "bundle_2" }],
    });
  });

  it("omits discounts when there is no coupon", async () => {
    await createBundleCheckoutSession({
      orgId: "org_1",
      items: [{ product: "gateway", priceId: "price_g" }],
      ...urls,
    });
    expect(create.mock.calls[0]![0]).not.toHaveProperty("discounts");
  });
});

describe("productsAlreadySubscribed", () => {
  it("names a product the organisation still pays for", () => {
    const rows = [
      { product: "sentinel", status: "active" },
      { product: "cspm", status: "past_due" },
      { product: "gateway", status: "canceled" },
    ];
    expect(productsAlreadySubscribed(rows, ["sentinel", "cspm", "gateway"])).toEqual([
      "sentinel",
      "cspm",
    ]);
  });

  it("lets a product with no row, or an ended subscription, check out", () => {
    const rows = [{ product: "gateway", status: "incomplete_expired" }];
    expect(productsAlreadySubscribed(rows, ["gateway", "vigilo"])).toEqual([]);
  });
});
