import { describe, expect, it } from "vitest";
import { isMissingClerkMiddlewareError } from "./middleware-error";

describe("isMissingClerkMiddlewareError", () => {
  it("recognises Clerk's auth()/getAuth() middleware-detection errors", () => {
    expect(
      isMissingClerkMiddlewareError(
        new Error("Clerk: auth() was called but Clerk can't detect usage of clerkMiddleware()."),
      ),
    ).toBe(true);
    expect(
      isMissingClerkMiddlewareError(
        new Error("Clerk: getAuth() was called but Clerk can't detect usage of clerkMiddleware()."),
      ),
    ).toBe(true);
  });

  it("ignores every other error and non-errors", () => {
    expect(isMissingClerkMiddlewareError(new Error("Clerk: invalid secret key"))).toBe(false);
    expect(isMissingClerkMiddlewareError("can't detect usage of clerkMiddleware()")).toBe(false);
    expect(isMissingClerkMiddlewareError(undefined)).toBe(false);
  });
});
