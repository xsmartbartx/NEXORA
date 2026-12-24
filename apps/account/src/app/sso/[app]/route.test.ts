import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => vi.fn());
vi.mock("@nexora/auth/server", () => ({
  auth,
  clerkClient: vi.fn(),
  currentUser: async () => ({
    id: "user_1",
    fullName: "Pat",
    firstName: "Pat",
    primaryEmailAddressId: "e1",
    emailAddresses: [
      { id: "e1", emailAddress: "Pat@Example.com", verification: { status: "verified" } },
    ],
  }),
}));
vi.mock("@/lib/neurawall-handoff", () => import("../../../lib/neurawall-handoff"));
vi.mock("@/lib/product-handoff", () => import("../../../lib/product-handoff"));

import { GET } from "./route";

const get = (query: string) =>
  GET(new Request(`https://account.onenexora.com/sso/aurex${query}`), {
    params: Promise.resolve({ app: "aurex" }),
  });
const claims = (url: URL) =>
  JSON.parse(Buffer.from(url.searchParams.get("token")!.split(".")[1]!, "base64url").toString());

describe("GET /sso/[app]", () => {
  beforeEach(() => {
    vi.stubEnv("AUREX_SSO_SECRET", "s".repeat(32));
    auth.mockReset().mockResolvedValue({ isAuthenticated: true, orgId: null, orgRole: null });
  });

  it("works as before without a state", async () => {
    const res = await get("");
    expect(res.status).toBe(303);
    const url = new URL(res.headers.get("location")!);
    expect([...url.searchParams.keys()]).toEqual(["token"]);
    expect(claims(url)).not.toHaveProperty("state");
  });

  it("returns a valid state in the URL and in the token", async () => {
    const state = "a".repeat(43);
    const url = new URL((await get(`?state=${state}`)).headers.get("location")!);
    expect(url.origin + url.pathname).toBe("https://aurex.onenexora.com/api/v1/auth/nexora");
    expect(url.searchParams.get("state")).toBe(state);
    expect(claims(url).state).toBe(state);
  });

  it("answers 400 to a bad state, before looking at the session", async () => {
    for (const bad of ["", "short", "a".repeat(129), "a%26b%3Dcccccccccccccccc"])
      expect((await get(`?state=${bad}`)).status).toBe(400);
    expect(auth).not.toHaveBeenCalled();
  });
});
