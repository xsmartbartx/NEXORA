import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = {
  rows: [] as { id: string; orgId: string; scopes: string[] }[],
  lookups: [] as unknown[],
  updates: 0,
  failUpdate: false,
};

vi.mock("./client", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: (condition: unknown) => {
          state.lookups.push(condition);
          return { limit: async () => state.rows };
        },
      }),
    }),
    update: () => ({
      set: () => ({
        where: () => {
          state.updates++;
          return state.failUpdate ? Promise.reject(new Error("db down")) : Promise.resolve();
        },
      }),
    }),
  },
}));

import { authenticateApiKey } from "./api-key-auth";

const request = (authorization?: string) =>
  new Request("https://api.onenexora.com/v1/products", {
    headers: authorization === undefined ? {} : { authorization },
  });

describe("authenticateApiKey", () => {
  beforeEach(() => {
    state.rows = [];
    state.lookups = [];
    state.updates = 0;
    state.failUpdate = false;
  });

  it.each([
    ["no header", undefined],
    ["an empty header", ""],
    ["another scheme", "Basic dXNlcjpwYXNz"],
    ["a scheme with no token", "Bearer"],
    ["a scheme with only spaces after it", "Bearer    "],
    ["a token with trailing junk", "Bearer nx_live_abc extra"],
  ])("rejects %s as missing without touching the database", async (_name, header) => {
    const result = await authenticateApiKey(request(header));
    expect(result).toMatchObject({ ok: false, status: 401, code: "missing_api_key" });
    expect(state.lookups).toHaveLength(0);
  });

  it("rejects a key with no matching, unrevoked row as invalid", async () => {
    const result = await authenticateApiKey(request("Bearer nx_live_unknown"));
    expect(result).toMatchObject({ ok: false, status: 401, code: "invalid_api_key" });
    expect(state.lookups).toHaveLength(1);
    expect(state.updates).toBe(0);
  });

  it("returns the key's id, organisation and scopes for a valid key", async () => {
    state.rows = [{ id: "key_1", orgId: "org_1", scopes: ["neurawall:link"] }];
    const result = await authenticateApiKey(request("Bearer nx_live_good"));
    expect(result).toEqual({
      ok: true,
      key: { keyId: "key_1", orgId: "org_1", scopes: ["neurawall:link"] },
    });
    expect(state.updates).toBe(1);
  });

  it.each(["bearer nx_live_good", "BEARER nx_live_good", "  Bearer   nx_live_good  "])(
    "accepts the scheme case-insensitively and tolerates extra whitespace (%j)",
    async (header) => {
      state.rows = [{ id: "key_1", orgId: "org_1", scopes: [] }];
      const result = await authenticateApiKey(request(header));
      expect(result.ok).toBe(true);
    },
  );

  it("never fails the request when recording last use fails", async () => {
    state.rows = [{ id: "key_1", orgId: "org_1", scopes: [] }];
    state.failUpdate = true;
    const result = await authenticateApiKey(request("Bearer nx_live_good"));
    expect(result.ok).toBe(true);
  });

  it("looks the key up by its SHA-256 hash, never the raw key", async () => {
    await authenticateApiKey(request("Bearer nx_live_secret"));
    const serialised = JSON.stringify(state.lookups[0], (_key, value: unknown) =>
      typeof value === "object" && value !== null && "table" in value ? "[column]" : value,
    );
    expect(serialised).not.toContain("nx_live_secret");
    const hash = crypto.createHash("sha256").update("nx_live_secret").digest("hex");
    expect(serialised).toContain(hash);
  });
});
