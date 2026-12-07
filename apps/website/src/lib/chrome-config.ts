import { defaultChromeConfig, type ChromeConfig } from "@nexora/chrome";
import { siteConfig } from "./site-config";

function url(value: string | undefined, fallback: string): string {
  return (value || fallback).replace(/\/$/, "");
}

/**
 * The global bar and footer on the apex site itself: `apexUrl: ""` keeps the
 * site's own pages as relative links (client-side navigation, and correct on
 * preview hosts); the other hosts honour the same env vars the site already
 * reads elsewhere.
 */
export const chromeConfig: ChromeConfig = {
  ...defaultChromeConfig,
  brand: siteConfig.name,
  apexUrl: "",
  consoleUrl: url(process.env.NEXT_PUBLIC_CONSOLE_URL, defaultChromeConfig.consoleUrl),
  accountUrl: url(process.env.NEXT_PUBLIC_ACCOUNT_URL, defaultChromeConfig.accountUrl),
  docsUrl: url(process.env.NEXT_PUBLIC_DOCS_URL, defaultChromeConfig.docsUrl),
  developersUrl: url(process.env.NEXT_PUBLIC_DEVELOPERS_URL, defaultChromeConfig.developersUrl),
  statusUrl: url(process.env.NEXT_PUBLIC_STATUS_URL, defaultChromeConfig.statusUrl),
};
