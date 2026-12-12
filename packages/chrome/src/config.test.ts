import { afterEach, describe, expect, it, vi } from "vitest";
import { apiOrigin, createChromeConfig } from "./config";
import { defaultChromeConfig } from "./nav";

const hosts = {
  NEXT_PUBLIC_WEBSITE_URL: "https://apex.example.test",
  NEXT_PUBLIC_CONSOLE_URL: "https://console.example.test",
  NEXT_PUBLIC_ACCOUNT_URL: "https://account.example.test",
  NEXT_PUBLIC_DOCS_URL: "https://docs.example.test",
  NEXT_PUBLIC_DEVELOPERS_URL: "https://developers.example.test",
  NEXT_PUBLIC_STATUS_URL: "https://status.example.test",
};

function stubHosts(values: Partial<Record<keyof typeof hosts, string | undefined>>) {
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
}

describe("createChromeConfig", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("falls back to the production hosts when no variable is set", () => {
    stubHosts(Object.fromEntries(Object.keys(hosts).map((name) => [name, undefined])));
    expect(createChromeConfig()).toEqual(defaultChromeConfig);
  });

  it("reads every host from its NEXT_PUBLIC_*_URL variable", () => {
    stubHosts(hosts);
    expect(createChromeConfig()).toEqual({
      brand: "NEXORA",
      apexUrl: "https://apex.example.test",
      apexHost: "apex.example.test",
      consoleUrl: "https://console.example.test",
      accountUrl: "https://account.example.test",
      docsUrl: "https://docs.example.test",
      developersUrl: "https://developers.example.test",
      statusUrl: "https://status.example.test",
    });
  });

  it("takes the theme cookie's domain from the website's host, without its port", () => {
    stubHosts({ NEXT_PUBLIC_WEBSITE_URL: "http://localhost:3000" });
    expect(createChromeConfig().apexHost).toBe("localhost");
    stubHosts({ NEXT_PUBLIC_WEBSITE_URL: "not a url" });
    expect(createChromeConfig().apexHost).toBeUndefined();
  });

  it("drops a trailing slash and treats an empty variable as unset", () => {
    stubHosts({ NEXT_PUBLIC_DOCS_URL: "https://docs.example.test/", NEXT_PUBLIC_CONSOLE_URL: "" });
    const config = createChromeConfig();
    expect(config.docsUrl).toBe("https://docs.example.test");
    expect(config.consoleUrl).toBe(defaultChromeConfig.consoleUrl);
  });

  it("lets an app name its section and the apex site keep relative links", () => {
    stubHosts(hosts);
    expect(createChromeConfig({ section: "developers" })).toMatchObject({
      section: "developers",
      apexUrl: "https://apex.example.test",
    });
    expect(createChromeConfig({ apexUrl: "" })).toMatchObject({
      apexUrl: "",
      apexHost: "apex.example.test",
      docsUrl: "https://docs.example.test",
    });
    expect(createChromeConfig().section).toBeUndefined();
  });
});

describe("apiOrigin", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("reads NEXT_PUBLIC_API_URL without a trailing slash, production when unset or empty", () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", undefined);
    expect(apiOrigin()).toBe("https://api.onenexora.com");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "");
    expect(apiOrigin()).toBe("https://api.onenexora.com");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.test/");
    expect(apiOrigin()).toBe("https://api.example.test");
  });
});
