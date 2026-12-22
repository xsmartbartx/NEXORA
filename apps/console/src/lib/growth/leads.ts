import { isEmailAddress } from "../email";

/** Pure rules of the lead register, unit-tested in leads.test.ts. Keys are what Postgres stores. */

export const LEAD_STAGES = {
  new: "New",
  contacted: "Contacted",
  qualified: "Qualified",
  customer: "Customer",
  disqualified: "Not a fit",
} as const;
export type LeadStage = keyof typeof LEAD_STAGES;

export const CONSENT_NAMES = {
  unknown: "Not recorded",
  granted: "Given",
  denied: "Refused or withdrawn",
  not_required: "Not needed (say why)",
} as const;
export type ConsentStatus = keyof typeof CONSENT_NAMES;

export const TOUCHPOINT_NAMES = {
  website_visit: "Website visit",
  content_engagement: "Content engagement",
  demo_request: "Demo request",
  sales_conversation: "Sales conversation",
  event_attendance: "Event attendance",
  partner_referral: "Partner referral",
  other: "Other",
} as const;
export type TouchpointType = keyof typeof TOUCHPOINT_NAMES;

const isKeyOf = <T extends object>(names: T, value: unknown): value is keyof T =>
  typeof value === "string" && Object.hasOwn(names, value);
export const isLeadStage = (value: unknown): value is LeadStage => isKeyOf(LEAD_STAGES, value);
export const isTouchpointType = (value: unknown): value is TouchpointType =>
  isKeyOf(TOUCHPOINT_NAMES, value);

/** Every field of the lead form, with its longest value. */
export const LEAD_FIELDS = {
  email: 254,
  name: 160,
  company: 160,
  campaignId: 64,
  source: 100,
  medium: 100,
  utmSource: 160,
  utmMedium: 160,
  utmCampaign: 160,
  utmContent: 160,
  utmTerm: 160,
  consentStatus: 20,
  consentSource: 200,
} as const;
export type LeadFormValues = Record<keyof typeof LEAD_FIELDS, string>;

export type LeadInput = Record<
  Exclude<keyof LeadFormValues, "email" | "consentStatus">,
  string | null
> & { email: string; consentStatus: ConsentStatus };

/** The form's trimmed values as a lead, or the first thing the person has to correct. */
export function parseLeadForm(
  values: LeadFormValues,
): { error: string } | { error: null; lead: LeadInput } {
  const email = values.email.toLowerCase();
  if (email.length > LEAD_FIELDS.email || !isEmailAddress(email)) {
    return { error: "Enter a valid email address." };
  }
  const fields = Object.keys(LEAD_FIELDS) as (keyof LeadFormValues)[];
  if (fields.some((field) => values[field].length > LEAD_FIELDS[field])) {
    return { error: "One of the fields is too long." };
  }
  const { consentStatus } = values;
  if (!isKeyOf(CONSENT_NAMES, consentStatus)) return { error: "Choose the consent status." };
  if ((consentStatus === "granted" || consentStatus === "not_required") && !values.consentSource) {
    return { error: "Say where the consent is recorded, or why it is not needed." };
  }
  const optional = Object.fromEntries(fields.map((field) => [field, values[field] || null]));
  return { error: null, lead: { ...(optional as LeadInput), email, consentStatus } };
}

interface Consent {
  consentStatus: string;
  consentSource: string | null;
  consentAt: Date | null;
}

/** When the person decided: now if the record of it changed, otherwise the time already stored. */
export function consentTime(
  next: Pick<Consent, "consentStatus" | "consentSource">,
  previous: Consent | null,
  now: Date,
): Date | null {
  if (next.consentStatus !== "granted" && next.consentStatus !== "denied") return null;
  const unchanged =
    previous?.consentStatus === next.consentStatus && previous.consentSource === next.consentSource;
  return (unchanged ? previous.consentAt : null) ?? now;
}

/** A pattern that finds `text` anywhere, with LIKE's own wildcards taken literally. */
export function containsPattern(text: string): string {
  return `%${text.replace(/[\\%_]/g, "\\$&")}%`;
}
