/** The parameters `@nexora/auth/campaign-source` reads at sign-up; the site has no sign-in of its own, so no @nexora/auth. */
const CAMPAIGN_KEYS = ["utm_source", "utm_medium", "utm_campaign"];

/** `href` with the landing page's `utm_*` parameters added, when it leads to one of `origins`. */
export function withCampaign(href: string, landingQuery: string, origins: string[]): string {
  if (!URL.canParse(href)) return href;
  const url = new URL(href);
  if (!origins.includes(url.origin)) return href;
  const landing = new URLSearchParams(landingQuery);
  let changed = false;
  for (const key of CAMPAIGN_KEYS) {
    const value = landing.get(key);
    if (value && !url.searchParams.has(key)) {
      url.searchParams.set(key, value);
      changed = true;
    }
  }
  return changed ? url.href : href;
}
