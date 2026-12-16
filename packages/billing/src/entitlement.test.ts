import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@nexora/database", () => ({ db: {}, productSuspensions: {}, subscriptions: {} }));

import { resolveProductEntitlement, wirePlanId } from "./entitlement";

afterEach(() => {
  vi.unstubAllEnvs();
});

const active = (planId: string, end = new Date(1_800_000_000_000)) => ({
  planId,
  status: "active",
  currentPeriodEnd: end,
});

describe("wirePlanId", () => {
  it("names the free tier Community where the product's app does", () => {
    expect(wirePlanId("neurawall", "free")).toBe("community");
    expect(wirePlanId("aurex", "free")).toBe("community");
    expect(wirePlanId("prism", "free")).toBe("community");
    expect(wirePlanId("vigilo", "free")).toBe("free");
    expect(wirePlanId("aurex", "pro")).toBe("pro");
  });
});

describe("resolveProductEntitlement", () => {
  it("is the subscribed plan and its period while active", () => {
    expect(resolveProductEntitlement("org_a", "omniflow", active("team"))).toEqual({
      org_id: "org_a",
      product: "omniflow",
      plan_id: "team",
      current_period_end: 1_800_000_000,
      complimentary: false,
      limits: { "omniflow.run": 2500 },
    });
  });

  it("is free with no row, or a row that is not active or trialing", () => {
    expect(resolveProductEntitlement("org_a", "prism", null).plan_id).toBe("community");
    expect(
      resolveProductEntitlement("org_a", "prism", { ...active("pro"), status: "past_due" }),
    ).toMatchObject({ plan_id: "community", current_period_end: null });
  });

  it("gives a complimentary organisation the top plan, with no period to expire", () => {
    vi.stubEnv("NEXORA_COMPLIMENTARY_ORG_IDS", "org_owner");
    expect(resolveProductEntitlement("org_owner", "aurex", null)).toMatchObject({
      plan_id: "enterprise",
      complimentary: true,
      current_period_end: null,
    });
  });

  it("puts a suspended product on its free plan, even for a complimentary organisation", () => {
    vi.stubEnv("NEXORA_COMPLIMENTARY_ORG_IDS", "org_owner");
    expect(resolveProductEntitlement("org_owner", "vigilo", active("pro"), true)).toMatchObject({
      plan_id: "free",
      complimentary: false,
    });
  });
});
