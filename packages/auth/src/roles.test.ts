import { describe, expect, it } from "vitest";
import { hasOrgRole } from "./roles";

describe("hasOrgRole", () => {
  it("accepts only an explicitly allowed role", () => {
    expect(hasOrgRole("org:admin", ["org:admin", "org:owner"])).toBe(true);
    expect(hasOrgRole("org:member", ["org:admin", "org:owner"])).toBe(false);
  });

  it("fails closed for missing roles and empty policies", () => {
    expect(hasOrgRole(null, ["org:admin"])).toBe(false);
    expect(hasOrgRole(undefined, ["org:admin"])).toBe(false);
    expect(hasOrgRole("", ["org:admin"])).toBe(false);
    expect(hasOrgRole("org:admin", [])).toBe(false);
  });

  it("does not normalise or infer role names", () => {
    expect(hasOrgRole("ORG:ADMIN", ["org:admin"])).toBe(false);
    expect(hasOrgRole("org:admin:extra", ["org:admin"])).toBe(false);
  });
});
