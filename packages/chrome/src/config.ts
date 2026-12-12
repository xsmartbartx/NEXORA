import { defaultChromeConfig, type ChromeConfig } from "./nav";

/** An origin from an env value: the fallback when unset or empty, without a trailing slash. */
function origin(value: string | undefined, fallback: string): string {
  return (value || fallback).replace(/\/$/, "");
}

/** The host name of an origin ("onenexora.com"), or undefined when it is not a URL. */
function hostOf(url: string): string | undefined {
  try {
    return new URL(url).hostname || undefined;
  } catch {
    return undefined;
  }
}

/**
 * The chrome's config for a Next app: every host from the NEXT_PUBLIC_*_URL variable the apps
 * already read for it (WEBSITE, CONSOLE, ACCOUNT, DOCS, DEVELOPERS, STATUS), falling back to
 * production, and `apexHost` from the website's. `overrides` win: an app on its own host names its
 * `section` (`{ section: "docs" }`), the apex site passes `apexUrl: ""` so its own pages stay
 * relative links (its `apexHost` stays the website's host).
 *
 * Each variable is written out by its full name on purpose: Next inlines `process.env.NEXT_PUBLIC_*`
 * into client code only where the whole name appears, never through a computed key.
 */
export function createChromeConfig(overrides: Partial<ChromeConfig> = {}): ChromeConfig {
  const apexUrl = origin(process.env.NEXT_PUBLIC_WEBSITE_URL, defaultChromeConfig.apexUrl);
  return {
    ...defaultChromeConfig,
    apexUrl,
    apexHost: hostOf(apexUrl),
    consoleUrl: origin(process.env.NEXT_PUBLIC_CONSOLE_URL, defaultChromeConfig.consoleUrl),
    accountUrl: origin(process.env.NEXT_PUBLIC_ACCOUNT_URL, defaultChromeConfig.accountUrl),
    docsUrl: origin(process.env.NEXT_PUBLIC_DOCS_URL, defaultChromeConfig.docsUrl),
    developersUrl: origin(
      process.env.NEXT_PUBLIC_DEVELOPERS_URL,
      defaultChromeConfig.developersUrl,
    ),
    statusUrl: origin(process.env.NEXT_PUBLIC_STATUS_URL, defaultChromeConfig.statusUrl),
    ...overrides,
  };
}

/**
 * The API origin the code samples call (`ListProductsRequest`): NEXT_PUBLIC_API_URL, production
 * when it is unset or empty, without a trailing slash.
 */
export function apiOrigin(): string {
  return origin(process.env.NEXT_PUBLIC_API_URL, "https://api.onenexora.com");
}
