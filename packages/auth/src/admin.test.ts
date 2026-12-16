import { describe, expect, it } from "vitest";
import { adminEmailFor, parseAdminAllowlist, parseOwnerPin, staffEmailFor } from "./admin";

const user = (emailAddress: string, status: string | null = "verified") => ({
  primaryEmailAddress: { emailAddress, verification: { status } },
});

describe("parseAdminAllowlist", () => {
  it("normalises case and whitespace and drops empties", () => {
    expect(parseAdminAllowlist(" Boss@Example.com, ,ops@example.com ")).toEqual([
      "boss@example.com",
      "ops@example.com",
    ]);
    expect(parseAdminAllowlist(undefined)).toEqual([]);
  });
});

describe("adminEmailFor", () => {
  const allowlist = ["boss@example.com"];

  it("admits a verified, allowlisted primary email regardless of case", () => {
    expect(adminEmailFor(user("Boss@Example.com"), allowlist)).toBe("boss@example.com");
  });

  it("rejects an allowlisted email that isn't verified", () => {
    expect(adminEmailFor(user("boss@example.com", "unverified"), allowlist)).toBeNull();
    expect(adminEmailFor(user("boss@example.com", null), allowlist)).toBeNull();
  });

  it("rejects everyone else, and everyone when the allowlist is empty", () => {
    expect(adminEmailFor(user("someone@example.com"), allowlist)).toBeNull();
    expect(adminEmailFor(user("boss@example.com"), [])).toBeNull();
    expect(adminEmailFor(null, allowlist)).toBeNull();
    expect(adminEmailFor({ primaryEmailAddress: null }, allowlist)).toBeNull();
  });
});

describe("staffEmailFor (owner pin)", () => {
  const allowlist = ["boss@example.com"];
  const owner = (id: string, emailAddress = "boss@example.com") => ({ id, ...user(emailAddress) });

  it("parses the pin, dropping empties", () => {
    expect(parseOwnerPin(" user_1, ,user_2 ")).toEqual(["user_1", "user_2"]);
    expect(parseOwnerPin(undefined)).toEqual([]);
  });

  it("admits the allowlisted email only on a pinned account", () => {
    expect(staffEmailFor(owner("user_1"), allowlist, ["user_1"])).toBe("boss@example.com");
    expect(staffEmailFor(owner("user_2"), allowlist, ["user_1"])).toBeNull();
    expect(staffEmailFor(user("boss@example.com"), allowlist, ["user_1"])).toBeNull();
  });

  it("still needs the verified allowlisted email on the pinned account", () => {
    expect(staffEmailFor(owner("user_1", "other@example.com"), allowlist, ["user_1"])).toBeNull();
    expect(
      staffEmailFor({ id: "user_1", ...user("boss@example.com", "unverified") }, allowlist, [
        "user_1",
      ]),
    ).toBeNull();
  });

  it("falls back to the allowlist alone when no pin is set", () => {
    expect(staffEmailFor(owner("user_9"), allowlist, [])).toBe("boss@example.com");
  });
});
