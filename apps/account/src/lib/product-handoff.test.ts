import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createHandoffToken, handoffUrl, isProductId } from "./product-handoff";

const SECRET = "s".repeat(32);
const user = {
  id: "user_1",
  email: "pat@example.com",
  name: "Pat",
  orgId: "org_1",
  orgName: "Acme",
  orgRole: "org:admin",
};
const decode = (t: string) => JSON.parse(Buffer.from(t.split(".")[1]!, "base64url").toString());
const tokenOf = (url: string) => new URL(url).searchParams.get("token")!;

describe("product hand-off", () => {
  it("knows only the listed apps", () => {
    expect(["cspm", "aurex", "prism", "omniflow"].every(isProductId)).toBe(true);
    for (const bad of ["neurawall", "constructor", "__proto__", "toString", ""])
      expect(isProductId(bad)).toBe(false);
  });

  it("signs a short-lived, one-time token for one app", () => {
    const t = createHandoffToken("aurex", SECRET, user, 1_000_000_000_000);
    const [h, b, sig] = t.split(".");
    expect(sig).toBe(createHmac("sha256", SECRET).update(`${h}.${b}`).digest("base64url"));
    const c = decode(t);
    expect(c).toMatchObject({
      sub: "user_1",
      email: "pat@example.com",
      org: "org_1",
      orgName: "Acme",
      role: "admin",
      aud: "aurex",
      iat: 1_000_000_000,
      exp: 1_000_000_120,
    });
    expect(c.jti).toMatch(/^[0-9a-f-]{36}$/);
    expect(decode(createHandoffToken("aurex", SECRET, user)).jti).not.toBe(c.jti);
  });

  it("never grants more than viewer to a non-admin, and gives users without an org a personal one", () => {
    expect(
      decode(createHandoffToken("cspm", SECRET, { ...user, orgRole: "org:member" })).role,
    ).toBe("viewer");
    const solo = decode(
      createHandoffToken("cspm", SECRET, { id: "user_2", email: "a@b.co", orgId: null }),
    );
    expect(solo).toMatchObject({ org: "personal_user_2", role: "admin" });
  });

  it("sends people only to the configured app address, and not at all without a secret", () => {
    expect(handoffUrl("cspm", user, {})).toBeNull();
    expect(handoffUrl("cspm", user, { CSPM_SSO_SECRET: "short" })).toBeNull();
    const url = handoffUrl("cspm", user, { CSPM_SSO_SECRET: SECRET })!;
    expect(url.startsWith("https://api.cspm.onenexora.com/api/auth/sso?token=")).toBe(true);
    expect(decode(tokenOf(url)).aud).toBe("cspm");
    const prism = handoffUrl("prism", user, {
      PRISM_SSO_SECRET: SECRET,
      PRISM_URL: "https://prism.example.test/ignored/path?x=1",
    })!;
    expect(prism.startsWith("https://prism.example.test/api/v1/auth/nexora?token=")).toBe(true);
    const omniflow = handoffUrl("omniflow", user, { OMNIFLOW_SSO_SECRET: SECRET })!;
    expect(omniflow.startsWith("https://omniflow.onenexora.com/v1/auth/nexora?token=")).toBe(true);
    expect(decode(tokenOf(omniflow))).toMatchObject({ aud: "omniflow", org: "org_1" });
  });

  it("signs the app's state into the token and echoes it, and adds nothing without one", () => {
    const env = { AUREX_SSO_SECRET: SECRET };
    const state = "Ab3_-".repeat(8);
    const url = handoffUrl("aurex", user, env, Date.now(), state)!;
    expect(new URL(url).searchParams.get("state")).toBe(state);
    expect(decode(tokenOf(url)).state).toBe(state);

    const plain = handoffUrl("aurex", user, env)!;
    expect([...new URL(plain).searchParams.keys()]).toEqual(["token"]);
    expect(decode(tokenOf(plain))).not.toHaveProperty("state");
  });

  it("refuses weak secrets and users without a usable email", () => {
    expect(() => createHandoffToken("prism", "short", user)).toThrow();
    expect(() => createHandoffToken("prism", SECRET, { ...user, email: "nope" })).toThrow();
  });
});
