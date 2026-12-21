import { describe, expect, it } from "vitest";
import { isEmailAddress } from "./email";

describe("isEmailAddress", () => {
  it.each(["jane@acme.com", "jane.smith+nexora@mail.acme.co.uk", "sales@sso.example"])(
    "accepts %s",
    (value) => expect(isEmailAddress(value)).toBe(true),
  );

  it.each([
    "",
    "jane",
    "jane@acme",
    "jane@@acme.com",
    "ja ne@acme.com",
    "jane@acme..com",
    "a@b.c ",
  ])("rejects %j", (value) => expect(isEmailAddress(value)).toBe(false));

  it("rejects an address longer than SMTP allows", () => {
    expect(isEmailAddress(`${"a".repeat(250)}@b.co`)).toBe(false);
  });
});
