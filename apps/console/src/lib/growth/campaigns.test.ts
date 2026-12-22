import { describe, expect, it } from "vitest";
import {
  CAMPAIGN_TRANSITIONS,
  campaignLabel,
  campaignLink,
  canChangeStatus,
  freeLabel,
  isCampaignStatus,
  parseBudget,
  parseCampaignForm,
  type CampaignFormValues,
} from "./campaigns";

describe("campaign statuses", () => {
  it("only lead to statuses that exist, and never to themselves", () => {
    for (const [from, targets] of Object.entries(CAMPAIGN_TRANSITIONS)) {
      expect(targets.every(isCampaignStatus)).toBe(true);
      expect(targets).not.toContain(from);
    }
  });

  it("a running campaign is paused or completed before it is archived", () => {
    expect(canChangeStatus("active", "archived")).toBe(false);
    expect(canChangeStatus("active", "completed")).toBe(true);
    expect(canChangeStatus("completed", "archived")).toBe(true);
  });

  it.each(["toString", "", "Active", null])("%j is not a status", (value) => {
    expect(isCampaignStatus(value)).toBe(false);
  });
});

describe("campaignLabel", () => {
  it.each([
    ["Q1 product launch", "q1-product-launch"],
    ["Święta 2026: Łódź!", "swieta-2026-lodz"],
    ["  --  ", "campaign"],
    ["発売", "campaign"],
    ["a".repeat(59) + " b", "a".repeat(59)],
  ])("%j becomes %j", (name, label) => expect(campaignLabel(name)).toBe(label));
});

describe("campaignLink", () => {
  const labels = { source: "linkedin", medium: "social", campaign: "launch" };

  it("adds the labels and keeps the rest of the address", () => {
    expect(campaignLink("https://onenexora.com/pricing?tab=year#plans", labels)).toBe(
      "https://onenexora.com/pricing?tab=year&utm_source=linkedin&utm_medium=social&utm_campaign=launch#plans",
    );
  });

  it("replaces labels the address already has", () => {
    expect(campaignLink("https://onenexora.com/?utm_source=old", labels)).toBe(
      "https://onenexora.com/?utm_source=linkedin&utm_medium=social&utm_campaign=launch",
    );
  });
});

describe("freeLabel", () => {
  it("numbers a label another campaign already uses", () => {
    expect(freeLabel("launch", new Set(["launch-2"]))).toBe("launch");
    expect(freeLabel("launch", new Set(["launch", "launch-2"]))).toBe("launch-3");
  });
});

describe("parseBudget", () => {
  it.each([
    ["0", 0],
    ["1200", 120_000],
    ["1200.5", 120_050],
    ["1 200,50", 120_050],
    ["19.99", 1999],
    ["20000000", 2_000_000_000],
  ])("reads %j", (raw, cents) => expect(parseBudget(raw)).toBe(cents));

  it.each(["-1", "abc", "1.234", "1,200.50", "20000000.01", "1e5"])("refuses %j", (raw) => {
    expect(parseBudget(raw)).toBeUndefined();
  });
});

describe("parseCampaignForm", () => {
  const values: CampaignFormValues = {
    name: "Launch",
    objective: "More sign-ups",
    landingUrl: "https://onenexora.com/pricing",
    startsAt: "2027-01-01",
    endsAt: "2027-01-31",
    budget: "1200.50",
    currency: "eur",
  };

  it("reads a complete form", () => {
    expect(parseCampaignForm(values)).toEqual({
      error: null,
      campaign: {
        name: "Launch",
        objective: "More sign-ups",
        landingUrl: "https://onenexora.com/pricing",
        startsAt: new Date("2027-01-01T00:00:00Z"),
        endsAt: new Date("2027-01-31T00:00:00Z"),
        budgetCents: 120_050,
        currency: "EUR",
      },
    });
  });

  it("only needs a name, an objective and a currency", () => {
    const empty = { landingUrl: "", startsAt: "", endsAt: "", budget: "" };
    expect(parseCampaignForm({ ...values, ...empty })).toMatchObject({
      error: null,
      campaign: { landingUrl: null, startsAt: null, endsAt: null, budgetCents: null },
    });
  });

  it.each([
    [{ name: "" }, /name/],
    [{ objective: "a".repeat(2001) }, /objective/],
    [{ landingUrl: "onenexora.com" }, /landing page/],
    [{ landingUrl: "http://onenexora.com" }, /landing page/],
    [{ landingUrl: "javascript:alert(1)" }, /landing page/],
    [{ startsAt: "tomorrow" }, /dates/],
    [{ endsAt: "2026-12-31" }, /end date/],
    [{ budget: "a lot" }, /budget/],
    [{ currency: "euro" }, /currency/],
  ])("explains what is wrong with %j", (change, error) => {
    expect(parseCampaignForm({ ...values, ...change }).error).toMatch(error);
  });
});
