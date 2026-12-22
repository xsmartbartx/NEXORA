/**
 * Which campaign link brought a new account, without cookies or anything else
 * stored in the browser. The `utm_*` parameters travel in links (website →
 * Console or Account → sign-up), are saved on the user when the account is
 * created, and are copied to the Stripe subscription at checkout, where the
 * staff revenue page reads them.
 *
 * Anyone can write these values (a link, their own user metadata), so they are
 * only ever a label in a staff report.
 */
export const CAMPAIGN_KEYS = ["utm_source", "utm_medium", "utm_campaign"] as const;
export type CampaignSource = Partial<Record<(typeof CAMPAIGN_KEYS)[number], string>>;

/** Name of the field in Clerk's `unsafeMetadata`. */
const METADATA_KEY = "campaign";

/** Keeps the known keys whose value looks like a campaign label; null when none does. */
export function parseCampaignSource(input: unknown): CampaignSource | null {
  if (typeof input !== "object" || input === null) return null;
  const source: CampaignSource = {};
  for (const key of CAMPAIGN_KEYS) {
    const value = (input as Record<string, unknown>)[key];
    if (typeof value !== "string") continue;
    const label = value.trim().toLowerCase();
    if (/^[\p{L}\p{N} ._+-]{1,100}$/u.test(label)) source[key] = label;
  }
  return Object.keys(source).length > 0 ? source : null;
}

/**
 * The campaign in a sign-in or sign-up page's query: directly, or inside the
 * `redirect_url` that Console and Account send a signed-out visitor with.
 */
export function campaignFromSignupQuery(
  query: Record<string, string | string[] | undefined>,
): CampaignSource | null {
  const direct = parseCampaignSource(query);
  if (direct) return direct;
  const back = query.redirect_url;
  if (typeof back !== "string" || !URL.canParse(back)) return null;
  return parseCampaignSource(Object.fromEntries(new URL(back).searchParams));
}

/** What `<SignIn>` and `<SignUp>` take to save the campaign on a new user. */
export function campaignMetadata(source: CampaignSource | null) {
  return source ? { [METADATA_KEY]: source } : undefined;
}

export function campaignFromMetadata(metadata: Record<string, unknown> | null | undefined) {
  return parseCampaignSource(metadata?.[METADATA_KEY]);
}
