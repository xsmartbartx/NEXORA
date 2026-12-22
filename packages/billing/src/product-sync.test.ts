import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@nexora/telemetry", () => ({ logEvent: vi.fn(async () => {}) }));

const listed: Record<string, unknown[]> = {};
vi.mock("./entitlement", () => ({
  listProductEntitlements: async (product: string) => listed[product] ?? [],
}));

import {
  canDeliverPlan,
  productSyncUrl,
  pushProductPlan,
  reconcileProductPlans,
  signProductSync,
  verifyProductSyncRequest,
} from "./product-sync";
import type { ProductEntitlement } from "./entitlement";

const entitlement = (product: string, org: string, plan: string): ProductEntitlement =>
  ({
    org_id: org,
    product,
    plan_id: plan,
    current_period_end: null,
    complimentary: false,
    limits: {},
  }) as ProductEntitlement;

beforeEach(() => {
  for (const key of Object.keys(listed)) delete listed[key];
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("canDeliverPlan", () => {
  beforeEach(() => {
    vi.stubEnv("AUREX_SYNC_SECRET", "");
    vi.stubEnv("OMNIFLOW_SYNC_SECRET", "");
    vi.stubEnv("PRISM_SYNC_SECRET", "");
    vi.stubEnv("PLAN_DELIVERY_PRODUCTS", "");
  });

  it("is false for a product whose app Core cannot tell", () => {
    expect(canDeliverPlan("aurex")).toBe(false);
  });

  it("is true once the shared secret is set", () => {
    vi.stubEnv("AUREX_SYNC_SECRET", "s");
    expect(canDeliverPlan("aurex")).toBe(true);
  });

  it("reads the wired products' names where the secrets themselves are not available", () => {
    // What compose renders from "${SENTINEL_SYNC_SECRET:+sentinel},${CSPM_SYNC_SECRET:+cspm},…".
    vi.stubEnv("PLAN_DELIVERY_PRODUCTS", ",,aurex,");
    expect(canDeliverPlan("aurex")).toBe(true);
    expect(canDeliverPlan("omniflow")).toBe(false);
  });

  it("is always true for NeuraWall and Prism, which pull with an API key", () => {
    expect(canDeliverPlan("neurawall")).toBe(true);
    expect(canDeliverPlan("prism")).toBe(true);
  });
});

describe("productSyncUrl", () => {
  it("is off until the product's secret is set", () => {
    vi.stubEnv("OMNIFLOW_SYNC_SECRET", "");
    expect(productSyncUrl("omniflow")).toBeNull();
  });

  it("uses the product's default endpoint, or the configured one", () => {
    vi.stubEnv("OMNIFLOW_SYNC_SECRET", "s");
    expect(productSyncUrl("omniflow")).toBe("https://omniflow.onenexora.com/api/internal/org-plan");
    vi.stubEnv("OMNIFLOW_SYNC_URL", "https://flows.example/hook");
    expect(productSyncUrl("omniflow")).toBe("https://flows.example/hook");
  });

  it("keeps Vigilo's older secret and URL names working", () => {
    vi.stubEnv("VIGILO_SYNC_SECRET", "");
    vi.stubEnv("NEXORA_SYNC_SECRET", "legacy");
    vi.stubEnv("VIGILO_API_URL", "https://vigilo-api.example/");
    expect(productSyncUrl("vigilo")).toBe("https://vigilo-api.example/v1/internal/org-plan");
  });

  it("never pushes to a self-hosted product by default: it pulls", () => {
    vi.stubEnv("NEURAWALL_SYNC_SECRET", "s");
    vi.stubEnv("PRISM_SYNC_SECRET", "s");
    expect(productSyncUrl("neurawall")).toBeNull();
    expect(productSyncUrl("prism")).toBeNull();
  });
});

describe("verifyProductSyncRequest", () => {
  const now = 1_800_000_000_000;
  const ts = String(now / 1000);
  const message = "GET /v1/internal/entitlements/aurex?org=org_abc1234567";

  beforeEach(() => vi.stubEnv("AUREX_SYNC_SECRET", "aurex-secret"));

  it("accepts the product's own signature over the timestamp and message", () => {
    const signature = signProductSync("aurex-secret", Number(ts), message);
    expect(verifyProductSyncRequest("aurex", { timestamp: ts, signature, message }, now)).toBe(
      true,
    );
  });

  it("rejects another product's secret, a changed message and a stale timestamp", () => {
    const wrongSecret = signProductSync("other", Number(ts), message);
    expect(
      verifyProductSyncRequest("aurex", { timestamp: ts, signature: wrongSecret, message }, now),
    ).toBe(false);
    const signature = signProductSync("aurex-secret", Number(ts), message);
    expect(
      verifyProductSyncRequest(
        "aurex",
        { timestamp: ts, signature, message: `${message}&org=org_other12345` },
        now,
      ),
    ).toBe(false);
    expect(
      verifyProductSyncRequest("aurex", { timestamp: ts, signature, message }, now + 301_000),
    ).toBe(false);
  });

  it("rejects everything for a product that is not wired", () => {
    vi.stubEnv("AUREX_SYNC_SECRET", "");
    const signature = signProductSync("", Number(ts), message);
    expect(verifyProductSyncRequest("aurex", { timestamp: ts, signature, message }, now)).toBe(
      false,
    );
  });
});

describe("pushProductPlan", () => {
  it("skips a product that is not wired, without a request", async () => {
    vi.stubEnv("AUREX_SYNC_SECRET", "");
    const fetchImpl = vi.fn();
    expect(await pushProductPlan(entitlement("aurex", "org_a", "pro"), { fetchImpl })).toBe(
      "skipped",
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("throws on a non-2xx answer so the caller can retry", async () => {
    vi.stubEnv("AUREX_SYNC_SECRET", "s");
    const fetchImpl = vi.fn(async () => new Response(null, { status: 500 }));
    await expect(
      pushProductPlan(entitlement("aurex", "org_a", "pro"), { fetchImpl }),
    ).rejects.toThrow("aurex plan sync failed with HTTP 500");
  });
});

describe("reconcileProductPlans", () => {
  it("pushes every known organisation of every wired product and counts failures", async () => {
    vi.stubEnv("AUREX_SYNC_SECRET", "s");
    vi.stubEnv("OMNIFLOW_SYNC_SECRET", "s");
    listed.aurex = [
      entitlement("aurex", "org_a", "pro"),
      entitlement("aurex", "org_b", "community"),
    ];
    listed.omniflow = [entitlement("omniflow", "org_a", "team")];
    const fetchImpl = vi.fn(async (url: string | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      return new Response(null, { status: body.clerk_org_id === "org_b" ? 503 : 200 });
    });
    const summaries = await reconcileProductPlans({
      products: ["aurex", "omniflow", "prism"],
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(summaries).toEqual([
      { product: "aurex", pushed: 1, failed: 1 },
      { product: "omniflow", pushed: 1, failed: 0 },
    ]);
  });
});
