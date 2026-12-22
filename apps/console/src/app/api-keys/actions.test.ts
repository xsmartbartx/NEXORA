import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  orgRole: "org:admin" as string | null,
  updated: [{ id: "key_1" }] as { id: string }[],
  insert: vi.fn(),
  update: vi.fn(),
  logEvent: vi.fn(async () => undefined),
}));

vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@nexora/auth/server", () => ({
  requireOrg: async () => ({ userId: "user_1", orgId: "org_1", orgRole: mocks.orgRole }),
}));
vi.mock("@nexora/telemetry", () => ({ logEventWithExecutor: mocks.logEvent }));
vi.mock("@nexora/database", () => {
  const tx = {
    insert: () => ({
      values: (row: unknown) => {
        mocks.insert(row);
        return { returning: async () => [{ id: "key_1" }] };
      },
    }),
    update: () => ({
      set: (row: unknown) => {
        mocks.update(row);
        return { where: () => ({ returning: async () => mocks.updated }) };
      },
    }),
  };
  return {
    NEURAWALL_LINK_SCOPE: "neurawall:link",
    PRISM_LINK_SCOPE: "prism:link",
    apiKeys: {},
    // Only transactions are offered: a write outside one would fail here.
    db: { transaction: (run: (executor: typeof tx) => unknown) => run(tx) },
  };
});

import { createApiKey, revokeApiKey } from "./actions";

function named(name: string): FormData {
  const data = new FormData();
  data.set("name", name);
  return data;
}

beforeEach(() => {
  mocks.orgRole = "org:admin";
  mocks.updated = [{ id: "key_1" }];
  vi.clearAllMocks();
});

describe("API key actions", () => {
  it("lets an organisation admin create a key and stores only its hash", async () => {
    const { key } = await createApiKey(named("CI"));
    expect(key).toMatch(/^nx_live_/);
    expect(JSON.stringify(mocks.insert.mock.calls)).not.toContain(key);
    expect(mocks.logEvent).toHaveBeenCalledOnce();
  });

  it.each(["org:member", null])("refuses role %s without touching the database", async (role) => {
    mocks.orgRole = role;
    await expect(createApiKey(named("CI"))).rejects.toThrow("Only organisation admins");
    await expect(revokeApiKey("key_1")).rejects.toThrow("Only organisation admins");
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.logEvent).not.toHaveBeenCalled();
  });

  it("refuses an over-long name", async () => {
    await expect(createApiKey(named("x".repeat(101)))).rejects.toThrow("too long");
  });

  it("audits a revocation only when a key was actually revoked", async () => {
    await revokeApiKey("key_1");
    expect(mocks.logEvent).toHaveBeenCalledOnce();
    // The audit event is written through the transaction, not beside it.
    expect(mocks.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: "console.api_key.revoked", orgId: "org_1" }),
      expect.objectContaining({ update: expect.any(Function) }),
    );
    mocks.updated = [];
    await revokeApiKey("key_of_another_org");
    expect(mocks.logEvent).toHaveBeenCalledOnce();
  });
});
