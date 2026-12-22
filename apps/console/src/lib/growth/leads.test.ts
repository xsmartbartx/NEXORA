import { describe, expect, it } from "vitest";
import {
  consentTime,
  containsPattern,
  isLeadStage,
  isTouchpointType,
  LEAD_FIELDS,
  type LeadFormValues,
  parseLeadForm,
} from "./leads";

const values: LeadFormValues = {
  ...(Object.fromEntries(Object.keys(LEAD_FIELDS).map((field) => [field, ""])) as LeadFormValues),
  email: "Jane@Acme.com",
  consentStatus: "unknown",
};

describe("parseLeadForm", () => {
  it("needs only an email", () => {
    expect(parseLeadForm(values)).toMatchObject({
      error: null,
      lead: { email: "jane@acme.com", name: null, campaignId: null, consentStatus: "unknown" },
    });
  });

  it.each([
    [{ email: "jane" }, /email/],
    [{ company: "a".repeat(161) }, /too long/],
    [{ consentStatus: "maybe" }, /consent status/],
    [{ consentStatus: "toString" }, /consent status/],
    [{ consentStatus: "granted" }, /where the consent/],
    [{ consentStatus: "not_required" }, /not needed/],
  ])("explains what is wrong with %j", (change, error) => {
    expect(parseLeadForm({ ...values, ...change }).error).toMatch(error);
  });

  it("a refusal needs no evidence", () => {
    expect(parseLeadForm({ ...values, consentStatus: "denied" }).error).toBeNull();
  });
});

describe("consentTime", () => {
  const now = new Date("2027-01-10T12:00:00Z");
  const before = new Date("2027-01-01T12:00:00Z");
  const given = { consentStatus: "granted", consentSource: "form 7", consentAt: before };

  it("is now for a new decision, also a withdrawal", () => {
    expect(consentTime(given, null, now)).toBe(now);
    expect(consentTime({ consentStatus: "denied", consentSource: "form 7" }, given, now)).toBe(now);
    expect(consentTime({ consentStatus: "granted", consentSource: "call" }, given, now)).toBe(now);
  });

  it("stays the same when something else about the lead is edited", () => {
    expect(consentTime(given, given, now)).toBe(before);
  });

  it("does not exist when nobody decided", () => {
    expect(consentTime({ consentStatus: "unknown", consentSource: null }, given, now)).toBeNull();
  });
});

describe("lead values", () => {
  it("accepts only known stages and touchpoints", () => {
    expect(isLeadStage("customer")).toBe(true);
    expect(isLeadStage("won")).toBe(false);
    expect(isTouchpointType("demo_request")).toBe(true);
    expect(isTouchpointType("lead_created")).toBe(false);
  });

  it("searches for wildcards literally", () => {
    expect(containsPattern("50%_a\\b")).toBe("%50\\%\\_a\\\\b%");
  });
});
