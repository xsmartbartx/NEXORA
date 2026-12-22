import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const clerk = vi.hoisted(() => ({ auth: vi.fn(), currentUser: vi.fn() }));

vi.mock("@clerk/nextjs/server", () => ({
  auth: clerk.auth,
  clerkClient: vi.fn(),
  currentUser: clerk.currentUser,
}));
vi.mock("next/navigation", () => ({ notFound: vi.fn(), redirect: vi.fn() }));

const { isAdmin } = await import("./server");

// The message Clerk 7 throws from auth() when clerkMiddleware() did not run for the request.
const missingMiddleware = new Error(
  "Clerk: auth() was called but Clerk can't detect usage of clerkMiddleware(). Please ensure the following:\n" +
    "- Your middleware matcher is configured to match this route or page.",
);

describe("isAdmin", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_test_placeholder");
    vi.stubEnv("NEXORA_ADMIN_EMAILS", "boss@example.com");
    // No owner pin, whatever the shell exports, so the allowlist alone decides.
    vi.stubEnv("NEXORA_OWNER_USER_IDS", "");
    clerk.auth.mockReset();
    clerk.currentUser.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("treats a request that skipped clerkMiddleware (a static-looking 404) as not staff", async () => {
    clerk.auth.mockRejectedValue(missingMiddleware);
    await expect(isAdmin()).resolves.toBe(false);
    expect(clerk.currentUser).not.toHaveBeenCalled();
  });

  it("still fails on any other Clerk error", async () => {
    clerk.auth.mockRejectedValue(new Error("Clerk: network error"));
    await expect(isAdmin()).rejects.toThrow("network error");
  });

  it("admits a signed-in, verified, allowlisted user", async () => {
    clerk.auth.mockResolvedValue({ isAuthenticated: true });
    clerk.currentUser.mockResolvedValue({
      id: "user_1",
      primaryEmailAddress: {
        emailAddress: "boss@example.com",
        verification: { status: "verified" },
      },
    });
    await expect(isAdmin()).resolves.toBe(true);
  });

  it("is false for a signed-out visitor and when Clerk is not configured", async () => {
    clerk.auth.mockResolvedValue({ isAuthenticated: false });
    await expect(isAdmin()).resolves.toBe(false);

    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "");
    clerk.auth.mockReset();
    await expect(isAdmin()).resolves.toBe(false);
    expect(clerk.auth).not.toHaveBeenCalled();
  });
});
