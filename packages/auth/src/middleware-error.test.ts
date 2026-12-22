import { describe, expect, it } from "vitest";
import { isMissingClerkMiddlewareError } from "./middleware-error";

describe("isMissingClerkMiddlewareError", () => {
  it("recognises Clerk's missing-middleware error", () => {
    const error = new Error(
      "Clerk: auth() was called but Clerk can't detect usage of clerkMiddleware(). Please ensure the following:",
    );
    expect(isMissingClerkMiddlewareError(error)).toBe(true);
  });

  it("leaves every other error alone", () => {
    expect(isMissingClerkMiddlewareError(new Error("Dynamic server usage: headers"))).toBe(false);
    expect(isMissingClerkMiddlewareError("can't detect usage of clerkMiddleware()")).toBe(false);
    expect(isMissingClerkMiddlewareError(undefined)).toBe(false);
  });
});
