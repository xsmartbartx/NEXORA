import { describe, expect, it } from "vitest";
import {
  campaignFromMetadata,
  campaignFromSignupQuery,
  campaignMetadata,
  parseCampaignSource,
} from "./campaign-source";

describe("parseCampaignSource", () => {
  it("keeps the three known labels, lower-cased", () => {
    expect(
      parseCampaignSource({ utm_source: " LinkedIn ", utm_campaign: "Q1-launch", utm_term: "x" }),
    ).toEqual({ utm_source: "linkedin", utm_campaign: "q1-launch" });
  });

  it.each([
    null,
    "utm_source",
    {},
    { utm_source: "" },
    { utm_source: ["a", "b"] },
    { utm_source: "<script>" },
    { utm_source: "jane@acme.com" },
    { utm_source: "a".repeat(101) },
  ])("refuses %j", (input) => expect(parseCampaignSource(input)).toBeNull());
});

describe("campaignFromSignupQuery", () => {
  it("reads the page's own query", () => {
    expect(campaignFromSignupQuery({ utm_source: "newsletter" })).toEqual({
      utm_source: "newsletter",
    });
  });

  it("reads the redirect_url a signed-out visitor arrives with", () => {
    const back = "https://console.onenexora.com/billing?utm_source=linkedin&utm_campaign=launch";
    expect(campaignFromSignupQuery({ redirect_url: back })).toEqual({
      utm_source: "linkedin",
      utm_campaign: "launch",
    });
  });

  it.each([{}, { redirect_url: "/billing?utm_source=x" }, { redirect_url: ["a", "b"] }])(
    "finds nothing in %j",
    (query) => expect(campaignFromSignupQuery(query)).toBeNull(),
  );
});

describe("campaign metadata", () => {
  it("survives the round trip through the user", () => {
    const source = { utm_source: "linkedin", utm_campaign: "launch" };
    expect(campaignFromMetadata(campaignMetadata(source))).toEqual(source);
  });

  it("leaves a user without a campaign untouched", () => {
    expect(campaignMetadata(null)).toBeUndefined();
    expect(campaignFromMetadata({})).toBeNull();
    expect(campaignFromMetadata(undefined)).toBeNull();
  });
});
