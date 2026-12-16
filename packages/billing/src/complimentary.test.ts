import { afterEach, describe, expect, it, vi } from "vitest";
import {
  COMPLIMENTARY_ORG_IDS_ENV,
  isComplimentaryOrg,
  parseComplimentaryOrgIds,
  topPlan,
} from "./complimentary";
import { resolveNeurawallEntitlement } from "./neurawall";
import { PRODUCT_IDS } from "./plans";
import { resolveOrgPlan } from "./subscription";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("parseComplimentaryOrgIds", () => {
  it("splits, trims and drops empty entries", () => {
    expect([...parseComplimentaryOrgIds(" org_a, ,org_b ,")]).toEqual(["org_a", "org_b"]);
  });

  it("is empty when unset", () => {
    expect(parseComplimentaryOrgIds(undefined).size).toBe(0);
    expect(parseComplimentaryOrgIds("").size).toBe(0);
  });
});

describe("isComplimentaryOrg", () => {
  it("admits only listed org ids, exactly", () => {
    expect(isComplimentaryOrg("org_a", "org_a,org_b")).toBe(true);
    expect(isComplimentaryOrg("org_c", "org_a,org_b")).toBe(false);
    expect(isComplimentaryOrg("ORG_A", "org_a")).toBe(false);
    expect(isComplimentaryOrg("org_", "org_a")).toBe(false);
  });

  it("never admits a missing org id, even with an empty-looking list", () => {
    expect(isComplimentaryOrg("", ",")).toBe(false);
    expect(isComplimentaryOrg(null, "org_a")).toBe(false);
    expect(isComplimentaryOrg(undefined, "org_a")).toBe(false);
  });

  it("reads the env var by default", () => {
    vi.stubEnv(COMPLIMENTARY_ORG_IDS_ENV, "org_owner");
    expect(isComplimentaryOrg("org_owner")).toBe(true);
    expect(isComplimentaryOrg("org_other")).toBe(false);
  });
});

describe("topPlan", () => {
  it("is each product's highest plan", () => {
    expect(topPlan("sentinel").id).toBe("scale");
    expect(topPlan("cspm").id).toBe("scale");
    expect(topPlan("gateway").id).toBe("scale");
    expect(topPlan("vigilo").id).toBe("pro");
    expect(topPlan("neurawall").id).toBe("enterprise");
    expect(topPlan("codereviewer").id).toBe("team");
    expect(topPlan("omniflow").id).toBe("team");
    expect(topPlan("aurex").id).toBe("enterprise");
    expect(topPlan("prism").id).toBe("business");
  });
});

describe("resolveOrgPlan", () => {
  it("gives a complimentary org the top plan of every product, with or without a subscription", () => {
    vi.stubEnv(COMPLIMENTARY_ORG_IDS_ENV, "org_owner");
    for (const product of PRODUCT_IDS) {
      expect(resolveOrgPlan("org_owner", null, product)).toEqual(topPlan(product));
      expect(resolveOrgPlan("org_owner", { planId: "free", status: "canceled" }, product)).toEqual(
        topPlan(product),
      );
    }
  });

  it("leaves every other org on its subscription", () => {
    vi.stubEnv(COMPLIMENTARY_ORG_IDS_ENV, "org_owner");
    expect(resolveOrgPlan("org_other", null, "sentinel").id).toBe("free");
    expect(resolveOrgPlan("org_other", { planId: "pro", status: "active" }, "sentinel").id).toBe(
      "pro",
    );
    expect(resolveOrgPlan("org_other", { planId: "scale", status: "past_due" }, "cspm").id).toBe(
      "free",
    );
  });

  it("grants nothing when the env var is unset", () => {
    vi.stubEnv(COMPLIMENTARY_ORG_IDS_ENV, "");
    expect(resolveOrgPlan("org_owner", null, "gateway").id).toBe("free");
  });
});

describe("resolveNeurawallEntitlement for a complimentary org", () => {
  it("is Enterprise with no period to expire", () => {
    vi.stubEnv(COMPLIMENTARY_ORG_IDS_ENV, "org_owner");
    expect(resolveNeurawallEntitlement("org_owner", null)).toEqual({
      org_id: "org_owner",
      plan_id: "enterprise",
      current_period_end: null,
    });
  });

  it("still respects a suspension", () => {
    vi.stubEnv(COMPLIMENTARY_ORG_IDS_ENV, "org_owner");
    expect(resolveNeurawallEntitlement("org_owner", null, true).plan_id).toBe("community");
  });
});
