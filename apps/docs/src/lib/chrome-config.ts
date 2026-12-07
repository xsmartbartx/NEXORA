import { defaultChromeConfig, type ChromeConfig } from "@nexora/chrome";

function origin(value: string | undefined, fallback: string): string {
  return (value || fallback).replace(/\/$/, "");
}

/**
 * The global bar and footer on the docs host. Docs is not the apex, so `apexUrl`
 * stays absolute (product pages, Pricing and the rest live on onenexora.com),
 * and `section: "docs"` makes Docs the bar's current section on every page.
 * Each host honours the env var the apps already read for it.
 */
export const chromeConfig: ChromeConfig = {
  ...defaultChromeConfig,
  section: "docs",
  apexUrl: origin(process.env.NEXT_PUBLIC_WEBSITE_URL, defaultChromeConfig.apexUrl),
  docsUrl: origin(process.env.NEXT_PUBLIC_DOCS_URL, defaultChromeConfig.docsUrl),
  consoleUrl: origin(process.env.NEXT_PUBLIC_CONSOLE_URL, defaultChromeConfig.consoleUrl),
  accountUrl: origin(process.env.NEXT_PUBLIC_ACCOUNT_URL, defaultChromeConfig.accountUrl),
  developersUrl: origin(process.env.NEXT_PUBLIC_DEVELOPERS_URL, defaultChromeConfig.developersUrl),
  statusUrl: origin(process.env.NEXT_PUBLIC_STATUS_URL, defaultChromeConfig.statusUrl),
};
