import { beforeEach, describe, expect, it, vi } from "vitest";

const state = {
  suspended: [] as { reason: string }[],
  used: 0,
  limits: {} as Record<string, number | null>,
  countCalls: [] as [string, string][],
};

vi.mock("@nexora/database", () => ({
  productSuspensions: { orgId: "org_id", product: "product", reason: "reason" },
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => state.suspended }) }) }),
  },
}));

vi.mock("@nexora/billing", () => ({
  isProductId: (value: string) => ["sentinel", "cspm", "gateway"].includes(value),
  getOrgPlan: async () => ({ name: "Free", limits: state.limits }),
}));

vi.mock("@nexora/telemetry", () => ({
  startOfCurrentBillingPeriod: () => new Date("2026-12-01T00:00:00Z"),
  countOrgEvents: async (orgId: string, action: string) => {
    state.countCalls.push([orgId, action]);
    return state.used;
  },
}));

import { checkEntitlement } from "./index";

describe("checkEntitlement", () => {
  beforeEach(() => {
    state.suspended = [];
    state.used = 0;
    state.limits = { "sentinel.scan": 20 };
    state.countCalls = [];
  });

  it("throws for a feature that belongs to no billed product", async () => {
    await expect(checkEntitlement("org_1", "unknown.thing")).rejects.toThrow(/billed product/);
  });

  it("denies everything for a suspended product, before looking at usage", async () => {
    state.suspended = [{ reason: "abuse" }];
    const result = await checkEntitlement("org_1", "sentinel.scan");
    expect(result.allowed).toBe(false);
    expect(result.reason).toMatch(/suspended/);
    expect(state.countCalls).toHaveLength(0);
  });

  it("allows a feature the plan does not meter", async () => {
    expect(await checkEntitlement("org_1", "sentinel.export")).toEqual({ allowed: true });
    expect(state.countCalls).toHaveLength(0);
  });

  it("allows an explicitly unlimited feature without counting", async () => {
    state.limits = { "sentinel.scan": null };
    expect(await checkEntitlement("org_1", "sentinel.scan")).toEqual({
      allowed: true,
      limit: null,
    });
    expect(state.countCalls).toHaveLength(0);
  });

  it("counts the feature's `.completed` events for this organisation", async () => {
    state.used = 19;
    const result = await checkEntitlement("org_1", "sentinel.scan");
    expect(result).toEqual({ allowed: true, limit: 20, used: 19 });
    expect(state.countCalls).toEqual([["org_1", "sentinel.scan.completed"]]);
  });

  it("denies once usage reaches the limit", async () => {
    state.used = 20;
    const result = await checkEntitlement("org_1", "sentinel.scan");
    expect(result).toMatchObject({ allowed: false, limit: 20, used: 20 });
    expect(result.reason).toBe(
      "Monthly limit reached (20/20 on the Free plan). It resets at the start of next month.",
    );
  });
});
