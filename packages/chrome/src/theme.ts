/**
 * The visitor's theme (ADR-0019): Light, Dark or System. The choice is saved in the `nx-theme`
 * cookie and applied as `data-nx-theme="light" | "dark"` on <html>, where tokens.css remaps the
 * surface scopes. No saved choice is Light, the approved look.
 *
 * Plain functions with no React or DOM globals, shared by the footer's switch (theme-switch.tsx)
 * and theme.test.ts. The blocking head script (theme-script.tsx) repeats `readThemeChoice` and
 * `resolveTheme` in a few lines of ES5; theme.test.ts holds the two to the same answers.
 */

export const THEME_COOKIE = "nx-theme";

/** The attribute on <html> that tokens.css keys the dark theme on. */
export const THEME_ATTRIBUTE = "data-nx-theme";

export type ThemeChoice = "light" | "dark" | "system";

/** What a choice resolves to on this device: System follows prefers-color-scheme. */
export type Theme = "light" | "dark";

/** The switch's options, in order. */
export const themeChoices: readonly ThemeChoice[] = ["light", "dark", "system"];

/** The media query System follows. */
export const DARK_QUERY = "(prefers-color-scheme: dark)";

/** One year, in seconds (the cookie's Max-Age). */
const ONE_YEAR = 60 * 60 * 24 * 365;

/** The cookie as `document.cookie` or a Cookie header lists it: the first valid one wins. */
export const SAVED_CHOICE = new RegExp(`(?:^|;\\s*)${THEME_COOKIE}=(light|dark|system)(?:;|$)`);

/**
 * The saved choice in a cookie string; `fallback` when there is none or it is not one of the
 * three. The sites default to Light (the approved look); the signed-in apps, which followed the
 * device before they had a switch, default to System.
 */
export function readThemeChoice(cookies: string, fallback: ThemeChoice = "light"): ThemeChoice {
  const saved = SAVED_CHOICE.exec(cookies)?.[1];
  return saved === "light" || saved === "dark" || saved === "system" ? saved : fallback;
}

export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): Theme {
  if (choice === "system") return prefersDark ? "dark" : "light";
  return choice;
}

/**
 * The cookie's Domain: the apex host (onenexora.com) when the page is on it or on one of its
 * subdomains, so one choice holds on every NEXORA host; none (a host-only cookie) anywhere else,
 * such as localhost, an IP address or a preview host. `apexHost` comes from the chrome's config.
 */
export function themeCookieDomain(
  hostname: string,
  apexHost: string | undefined,
): string | undefined {
  const apex = apexHost?.trim().toLowerCase().replace(/^\./, "");
  if (!apex?.includes(".") || /^[\d.]+$/.test(apex) || apex.includes(":")) return undefined;
  const host = hostname.toLowerCase();
  return host === apex || host.endsWith(`.${apex}`) ? apex : undefined;
}

/**
 * The `document.cookie` assignments that save `choice`, in order: Path=/, a year, SameSite=Lax,
 * Secure on https, and the apex Domain where it applies. With a Domain, a host-only cookie of the
 * same name is cleared first, so it can never shadow the shared one on this host.
 */
export function themeCookies(
  choice: ThemeChoice,
  page: { hostname: string; protocol: string },
  apexHost: string | undefined,
): string[] {
  const domain = themeCookieDomain(page.hostname, apexHost);
  const attributes = ["Path=/", `Max-Age=${ONE_YEAR}`, "SameSite=Lax"];
  if (domain) attributes.push(`Domain=${domain}`);
  if (page.protocol === "https:") attributes.push("Secure");
  const save = [`${THEME_COOKIE}=${choice}`, ...attributes].join("; ");
  return domain ? [`${THEME_COOKIE}=; Path=/; Max-Age=0`, save] : [save];
}
