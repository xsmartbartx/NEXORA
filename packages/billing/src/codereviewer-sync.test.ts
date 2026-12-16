import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { codereviewerLinkUrl, codereviewerPlanFor, signCodeReviewer } from "./codereviewer-sync";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("codereviewerPlanFor", () => {
  it("is the subscribed tier only while the subscription is active or trialing", () => {
    expect(codereviewerPlanFor("pro", "active")).toBe("pro");
    expect(codereviewerPlanFor("team", "trialing")).toBe("team");
    for (const status of ["past_due", "canceled", "unpaid", "incomplete", "paused"]) {
      expect(codereviewerPlanFor("team", status)).toBe("free");
    }
    expect(codereviewerPlanFor("scale", "active")).toBe("free");
  });
});

describe("signCodeReviewer", () => {
  it("is HMAC-SHA256 over '<prefix><timestamp>.<body>' in hex", () => {
    const expected = createHmac("sha256", "s3cret").update('1700000000.{"a":1}').digest("hex");
    expect(signCodeReviewer("s3cret", 1_700_000_000, '{"a":1}')).toBe(expected);
    expect(signCodeReviewer("k", 1, "b", "link.")).toBe(
      createHmac("sha256", "k").update("link.1.b").digest("hex"),
    );
    expect(signCodeReviewer("k", 1, "b", "link.")).not.toBe(signCodeReviewer("k", 1, "b"));
  });
});

describe("codereviewerLinkUrl", () => {
  const grant = {
    orgId: "org_2abcdefghijkl",
    orgName: "Acme Inc",
    accountId: "6f1c1f9e-0000-4000-8000-000000000000",
    nonce: "n".repeat(43),
    planId: "pro" as const,
  };

  it("refuses to sign without the shared secret", () => {
    vi.stubEnv("CODEREVIEWER_SYNC_SECRET", "");
    expect(() => codereviewerLinkUrl(grant)).toThrow(/not configured/);
  });

  it("sends the browser to CodeReviewer's fixed origin with a grant signed under the link prefix", () => {
    vi.stubEnv("CODEREVIEWER_SYNC_SECRET", "s3cret");
    vi.stubEnv("CODEREVIEWER_URL", "https://cr.test");
    const url = new URL(codereviewerLinkUrl(grant, 1_700_000_000_000));
    expect(url.origin + url.pathname).toBe("https://cr.test/api/nexora/link/complete");

    const body = Buffer.from(url.searchParams.get("grant")!, "base64url").toString("utf8");
    expect(JSON.parse(body)).toEqual({
      org_id: grant.orgId,
      org_name: "Acme Inc",
      account_id: grant.accountId,
      nonce: grant.nonce,
      plan_id: "pro",
    });
    expect(url.searchParams.get("ts")).toBe("1700000000");
    expect(url.searchParams.get("sig")).toBe(
      createHmac("sha256", "s3cret").update(`link.1700000000.${body}`).digest("hex"),
    );
  });
});
