import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  orgRole: "org:admin" as string,
  rows: [] as { product: string; stripeCustomerId: string }[],
  deliverable: new Set<string>(),
  createCheckoutSession: vi.fn(async () => "https://checkout.stripe.test/one"),
  createBundleCheckoutSession: vi.fn(async () => "https://checkout.stripe.test/bundle"),
  createPortalSession: vi.fn(async () => "https://billing.stripe.test/portal"),
}));

vi.mock("next/navigation", () => ({
  // The real redirect() also leaves the action by throwing.
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock("@nexora/auth/server", () => ({
  requireOrg: async () => ({ orgId: "org_1", orgRole: mocks.orgRole }),
}));
vi.mock("@nexora/billing", () => ({
  canDeliverPlan: (product: string) => mocks.deliverable.has(product),
  createBundleCheckoutSession: mocks.createBundleCheckoutSession,
  createCheckoutSession: mocks.createCheckoutSession,
  createPortalSession: mocks.createPortalSession,
  getOrgStripeCustomerId: async () => "cus_1",
  getOrgSubscriptions: async () => mocks.rows,
  getPlan: () => ({ stripePriceIds: { month: "price_m", year: "price_y" } }),
  isBundleProductId: (id: string) => ["sentinel", "cspm", "gateway"].includes(id),
  isComplimentaryOrg: () => false,
  isProductId: () => true,
  productsAlreadySubscribed: (rows: { product: string }[], products: string[]) =>
    products.filter((product) => rows.some((row) => row.product === product)),
}));

import { openBillingPortal, startBundleCheckout, startCheckout } from "./actions";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}
const aurexPro = () => form({ product: "aurex", tier: "pro", interval: "month" });
const bundle = () =>
  form({
    items: JSON.stringify([
      { product: "sentinel", tier: "pro" },
      { product: "cspm", tier: "pro" },
    ]),
    interval: "month",
  });

beforeEach(() => {
  mocks.orgRole = "org:admin";
  mocks.rows = [];
  mocks.deliverable = new Set(["aurex", "sentinel", "cspm"]);
  vi.clearAllMocks();
});

describe("billing actions", () => {
  it("sends an admin to Stripe for a product whose app gets its plan", async () => {
    await expect(startCheckout(aurexPro())).rejects.toThrow("REDIRECT https://checkout.stripe");
    await expect(startBundleCheckout(bundle())).rejects.toThrow("REDIRECT https://checkout.stripe");
  });

  it("refuses to sell a product whose app would not get the plan", async () => {
    mocks.deliverable = new Set(["sentinel"]);
    await expect(startCheckout(aurexPro())).rejects.toThrow("aurex plans are not sold here yet");
    await expect(startBundleCheckout(bundle())).rejects.toThrow("cspm plans are not sold here yet");
    expect(mocks.createCheckoutSession).not.toHaveBeenCalled();
    expect(mocks.createBundleCheckoutSession).not.toHaveBeenCalled();
  });

  it("still lets an organisation that already pays change its plan", async () => {
    mocks.deliverable = new Set();
    mocks.rows = [{ product: "aurex", stripeCustomerId: "cus_1" }];
    await expect(startCheckout(aurexPro())).rejects.toThrow("REDIRECT https://billing.stripe");
  });

  it("refuses every action for a member who is not an admin", async () => {
    mocks.orgRole = "org:member";
    // An existing subscription used to open the Customer Portal, where it can be cancelled.
    mocks.rows = [{ product: "aurex", stripeCustomerId: "cus_1" }];
    for (const run of [
      () => startCheckout(aurexPro()),
      () => startBundleCheckout(bundle()),
      () => openBillingPortal(),
    ]) {
      await expect(run()).rejects.toThrow("Only organisation admins");
    }
    expect(mocks.createPortalSession).not.toHaveBeenCalled();
  });
});
