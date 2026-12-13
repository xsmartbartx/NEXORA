import { beforeEach, describe, expect, it, vi } from "vitest";

const state = { rows: [] as Record<string, unknown>[] };

vi.mock("@nexora/database", () => ({
  subscriptions: { orgId: "org_id", product: "product" },
  db: {
    select: () => ({
      from: () => ({
        where: () => {
          const all = Promise.resolve(state.rows) as Promise<unknown[]> & {
            limit: (n: number) => Promise<unknown[]>;
          };
          all.limit = async (n: number) => state.rows.slice(0, n);
          return all;
        },
      }),
    }),
  },
}));

import {
  getOrgPlan,
  getOrgStripeCustomerId,
  getOrgSubscription,
  resolvePlanForSubscription,
} from "./subscription";

describe("resolvePlanForSubscription", () => {
  it("gives the free plan when there is no subscription", () => {
    expect(resolvePlanForSubscription(null, "sentinel").id).toBe("free");
  });

  it.each(["active", "trialing"])("honours the plan of a %s subscription", (status) => {
    expect(resolvePlanForSubscription({ planId: "pro", status }, "sentinel").id).toBe("pro");
  });

  it.each(["canceled", "past_due", "incomplete", "unpaid"])(
    "drops a %s subscription to the free plan",
    (status) => {
      expect(resolvePlanForSubscription({ planId: "scale", status }, "cspm").id).toBe("free");
    },
  );

  it("falls back to free for a plan id the catalog does not know", () => {
    expect(resolvePlanForSubscription({ planId: "legacy", status: "active" }, "gateway").id).toBe(
      "free",
    );
  });

  it("resolves the plan of the asked product, not another one", () => {
    const plan = resolvePlanForSubscription({ planId: "pro", status: "active" }, "cspm");
    expect(plan.product).toBe("cspm");
  });
});

describe("subscription reads", () => {
  beforeEach(() => {
    state.rows = [];
  });

  it("reads no row as null and the free plan", async () => {
    expect(await getOrgSubscription("org_1", "sentinel")).toBeNull();
    expect((await getOrgPlan("org_1", "sentinel")).id).toBe("free");
    expect(await getOrgStripeCustomerId("org_1")).toBeNull();
  });

  it("reads the plan off the organisation's row", async () => {
    state.rows = [{ planId: "business", status: "active", stripeCustomerId: "cus_1" }];
    expect((await getOrgPlan("org_1", "sentinel")).id).toBe("business");
    expect(await getOrgStripeCustomerId("org_1")).toBe("cus_1");
  });
});
