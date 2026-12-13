import { NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiKeyAuthResult } from "@nexora/database";

const state = {
  auth: { ok: true, key: { keyId: "key_1", orgId: "org_1", scopes: [] } } as ApiKeyAuthResult,
  rate: { limited: false, limit: 60, remaining: 59, resetAt: 1_800_000_000_500 },
  rateCalls: [] as [string, string][],
};

vi.mock("@nexora/database", () => ({
  authenticateApiKey: async () => state.auth,
}));

vi.mock("./rate-limit", () => ({
  checkRateLimit: async (keyId: string, namespace: string) => {
    state.rateCalls.push([keyId, namespace]);
    return state.rate;
  },
}));

import { withApiKey } from "./with-api-key";

const request = new Request("https://api.onenexora.com/v1/products");

describe("withApiKey", () => {
  beforeEach(() => {
    state.auth = { ok: true, key: { keyId: "key_1", orgId: "org_1", scopes: [] } };
    state.rate = { limited: false, limit: 60, remaining: 59, resetAt: 1_800_000_000_500 };
    state.rateCalls = [];
  });

  it("answers a failed authentication with the standard error and no handler call", async () => {
    state.auth = { ok: false, status: 401, code: "invalid_api_key", message: "Nope." };
    const handler = vi.fn();
    const response = await withApiKey(request, "api", handler);
    expect(response.status).toBe(401);
    const body = (await response.json()) as {
      error: { code: string; message: string; request_id: string };
    };
    expect(body.error).toMatchObject({ code: "invalid_api_key", message: "Nope." });
    expect(body.error.request_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(handler).not.toHaveBeenCalled();
    expect(state.rateCalls).toHaveLength(0);
  });

  it("calls the handler with the key and adds rate-limit headers", async () => {
    const handler = vi.fn(async () => NextResponse.json({ ok: true }));
    const response = await withApiKey(request, "gateway", handler);
    expect(handler).toHaveBeenCalledWith(state.auth.ok && state.auth.key);
    expect(state.rateCalls).toEqual([["key_1", "gateway"]]);
    expect(response.status).toBe(200);
    expect(response.headers.get("X-RateLimit-Limit")).toBe("60");
    expect(response.headers.get("X-RateLimit-Remaining")).toBe("59");
    expect(response.headers.get("X-RateLimit-Reset")).toBe("1800000000");
  });

  it("answers 429 with the same headers when limited, without calling the handler", async () => {
    state.rate = { limited: true, limit: 60, remaining: 0, resetAt: 1_800_000_000_000 };
    const handler = vi.fn();
    const response = await withApiKey(request, "api", handler);
    expect(response.status).toBe(429);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "rate_limited",
    );
    expect(response.headers.get("X-RateLimit-Remaining")).toBe("0");
    expect(handler).not.toHaveBeenCalled();
  });
});
