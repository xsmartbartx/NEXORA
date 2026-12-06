import { describe, expect, it } from "vitest";
import { isAuthorizedCronRequest } from "./cron-auth";

describe("isAuthorizedCronRequest", () => {
  const secret = "a".repeat(48);
  it("accepts the exact configured bearer token", () => {
    expect(isAuthorizedCronRequest(`Bearer ${secret}`, secret)).toBe(true);
  });
  it("rejects absent and malformed credentials", () => {
    expect(isAuthorizedCronRequest(null, secret)).toBe(false);
    expect(isAuthorizedCronRequest(secret, secret)).toBe(false);
    expect(isAuthorizedCronRequest(`Bearer ${secret}`, undefined)).toBe(false);
    expect(isAuthorizedCronRequest(`Bearer ${secret}`, "short")).toBe(false);
  });
  it("rejects a token with a different value or length", () => {
    expect(isAuthorizedCronRequest(`Bearer ${"b".repeat(48)}`, secret)).toBe(false);
    expect(isAuthorizedCronRequest(`Bearer ${secret.slice(1)}`, secret)).toBe(false);
  });
});
