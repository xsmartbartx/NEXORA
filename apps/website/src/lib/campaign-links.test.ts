import { describe, expect, it } from "vitest";
import { withCampaign } from "./campaign-links";

const origins = ["https://console.example.com", "https://account.example.com"];
const landing = "?utm_source=linkedin&utm_campaign=launch&utm_term=x&gclid=y";

describe("withCampaign", () => {
  it("adds the campaign to a Console link and keeps the link's own query", () => {
    expect(
      withCampaign("https://console.example.com/billing?interval=year", landing, origins),
    ).toBe(
      "https://console.example.com/billing?interval=year&utm_source=linkedin&utm_campaign=launch",
    );
  });

  it("does not replace a campaign the link already names", () => {
    const href = "https://console.example.com/?utm_source=a&utm_campaign=b";
    expect(withCampaign(href, landing, origins)).toBe(href);
  });

  it.each([
    "https://github.com/x",
    "https://console.example.com.evil.test/",
    "mailto:a@example.com",
    "",
  ])("leaves %j alone", (href) => expect(withCampaign(href, landing, origins)).toBe(href));

  it("changes nothing without a campaign", () => {
    expect(withCampaign("https://console.example.com", "?q=1", origins)).toBe(
      "https://console.example.com",
    );
  });
});
