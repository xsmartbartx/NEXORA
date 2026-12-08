import { describe, expect, it } from "vitest";
import { createAttributionToken, hashAttributionToken } from "./growth-attribution-token";

describe("Growth attribution tokens", () => {
  it("creates a 256-bit base64url token and a SHA-256 hash", () => {
    const result = createAttributionToken();

    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(result.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(result.tokenHash).toBe(hashAttributionToken(result.token));
    expect(result.tokenHash).not.toContain(result.token);
  });

  it("creates unique tokens for separate references", () => {
    const first = createAttributionToken();
    const second = createAttributionToken();

    expect(first.token).not.toBe(second.token);
    expect(first.tokenHash).not.toBe(second.tokenHash);
  });

  it("rejects malformed or undersized tokens before hashing", () => {
    expect(() => hashAttributionToken("")).toThrow("invalid format");
    expect(() => hashAttributionToken("not-a-secure-token")).toThrow("invalid format");
    expect(() => hashAttributionToken("x".repeat(42))).toThrow("invalid format");
  });
});
