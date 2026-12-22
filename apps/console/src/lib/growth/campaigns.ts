/** Pure rules of Growth campaigns, unit-tested in campaigns.test.ts. */

/** Which statuses a campaign can move to from each one. */
export const CAMPAIGN_TRANSITIONS = {
  draft: ["planned", "active", "archived"],
  planned: ["active", "draft", "archived"],
  active: ["paused", "completed"],
  paused: ["active", "completed"],
  completed: ["active", "archived"],
  archived: ["draft"],
} as const satisfies Record<string, readonly string[]>;
export type CampaignStatus = keyof typeof CAMPAIGN_TRANSITIONS;

export function isCampaignStatus(value: unknown): value is CampaignStatus {
  return typeof value === "string" && Object.hasOwn(CAMPAIGN_TRANSITIONS, value);
}

export function canChangeStatus(from: CampaignStatus, to: CampaignStatus): boolean {
  return (CAMPAIGN_TRANSITIONS[from] as readonly string[]).includes(to);
}

/** "Święta 2026: Launch!" → "swieta-2026-launch"; "campaign" when nothing readable is left. */
export function campaignLabel(name: string): string {
  const label = name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("ł", "l")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 60)
    .replace(/^-+|-+$/g, "");
  return label || "campaign";
}

/** Where a campaign's links are usually placed, with the labels that revenue is grouped by. */
export const LINK_CHANNELS = [
  { name: "LinkedIn", source: "linkedin", medium: "social" },
  { name: "X", source: "x", medium: "social" },
  { name: "YouTube", source: "youtube", medium: "video" },
  { name: "Newsletter", source: "newsletter", medium: "email" },
  { name: "Google Ads", source: "google", medium: "cpc" },
] as const;

function isWebAddress(value: string): boolean {
  return URL.canParse(value) && new URL(value).protocol === "https:";
}

/** `landingUrl` with the labels that say which campaign and channel a visit came from. */
export function campaignLink(
  landingUrl: string,
  labels: { source: string; medium: string; campaign: string },
): string {
  const url = new URL(landingUrl);
  url.searchParams.set("utm_source", labels.source);
  url.searchParams.set("utm_medium", labels.medium);
  url.searchParams.set("utm_campaign", labels.campaign);
  return url.href;
}

/** The label itself, or with the first free number after it: links must point to one campaign. */
export function freeLabel(label: string, taken: ReadonlySet<string>): string {
  if (!taken.has(label)) return label;
  let number = 2;
  while (taken.has(`${label}-${number}`)) number += 1;
  return `${label}-${number}`;
}

const MAX_BUDGET_CENTS = 2_000_000_000;

/** An amount as people write it ("1200.50", "1 200,50") in cents; undefined when it is not one. */
export function parseBudget(raw: string): number | undefined {
  const value = raw.replace(/\s/g, "").replace(",", ".");
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(value)) return undefined;
  const cents = Math.round(Number(value) * 100);
  return cents <= MAX_BUDGET_CENTS ? cents : undefined;
}

export const CAMPAIGN_FIELDS = [
  "name",
  "objective",
  "landingUrl",
  "startsAt",
  "endsAt",
  "budget",
  "currency",
] as const;
export type CampaignFormValues = Record<(typeof CAMPAIGN_FIELDS)[number], string>;

export interface CampaignInput {
  name: string;
  objective: string;
  landingUrl: string | null;
  startsAt: Date | null;
  endsAt: Date | null;
  budgetCents: number | null;
  currency: string;
}

/** The form's trimmed values as a campaign, or the first thing the person has to correct. */
export function parseCampaignForm(
  values: CampaignFormValues,
): { error: string } | { error: null; campaign: CampaignInput } {
  const { name, objective, landingUrl, budget } = values;
  if (!name || name.length > 160) return { error: "Enter a name of up to 160 characters." };
  if (!objective || objective.length > 2000) {
    return { error: "Enter an objective of up to 2,000 characters." };
  }
  if (landingUrl && (landingUrl.length > 2000 || !isWebAddress(landingUrl))) {
    return { error: "Enter the landing page as a full address that starts with https://." };
  }

  const startsAt = values.startsAt ? new Date(values.startsAt) : null;
  const endsAt = values.endsAt ? new Date(values.endsAt) : null;
  if ([startsAt, endsAt].some((date) => date && Number.isNaN(date.getTime()))) {
    return { error: "Enter dates as year, month and day." };
  }
  if (startsAt && endsAt && endsAt < startsAt) {
    return { error: "The end date must be on or after the start date." };
  }

  const budgetCents = budget ? parseBudget(budget) : null;
  if (budgetCents === undefined) {
    return { error: "Enter the budget as an amount up to 20,000,000, such as 1200 or 1200.50." };
  }
  const currency = values.currency.toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    return { error: "Enter the currency as a three-letter code, such as USD." };
  }
  return {
    error: null,
    campaign: {
      name,
      objective,
      landingUrl: landingUrl || null,
      startsAt,
      endsAt,
      budgetCents,
      currency,
    },
  };
}
