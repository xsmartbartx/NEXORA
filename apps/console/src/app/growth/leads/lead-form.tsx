"use client";

import { useActionState } from "react";
import { Button } from "@nexora/ui";
import { CONSENT_NAMES, LEAD_FIELDS, type LeadFormValues } from "@/lib/growth/leads";
import { type LeadFormState, saveGrowthLead } from "./actions";

const initialState: LeadFormState = { error: null, saves: 0 };

const EMPTY: LeadFormValues = {
  ...(Object.fromEntries(Object.keys(LEAD_FIELDS).map((field) => [field, ""])) as LeadFormValues),
  consentStatus: "unknown",
};

const inputClass = "min-w-0 rounded-lg border border-border bg-background px-3 py-2";

const LINK_LABELS = [
  ["utmSource", "utm_source"],
  ["utmMedium", "utm_medium"],
  ["utmCampaign", "utm_campaign"],
  ["utmContent", "utm_content"],
  ["utmTerm", "utm_term"],
] as const;

/** Adds a lead, or edits the one in `lead`. */
export function LeadForm({
  campaigns,
  lead,
}: Readonly<{
  campaigns: { id: string; name: string }[];
  lead?: { id: string; values: LeadFormValues };
}>) {
  const [state, formAction, pending] = useActionState(saveGrowthLead, initialState);
  const values = state.values ?? lead?.values ?? EMPTY;
  const input = (name: keyof LeadFormValues, label: string, placeholder?: string) => (
    <label className="grid gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      <input
        name={name}
        type={name === "email" ? "email" : "text"}
        required={name === "email"}
        maxLength={LEAD_FIELDS[name]}
        defaultValue={values[name]}
        placeholder={placeholder}
        className={inputClass}
      />
    </label>
  );

  return (
    // Remounted when the values change: React empties the fields after each submission.
    <form key={JSON.stringify([state.saves, values])} action={formAction} className="grid gap-4">
      {lead ? <input type="hidden" name="leadId" value={lead.id} /> : null}
      <div className="grid gap-4 md:grid-cols-2">
        {input("email", "Email")}
        {input("name", "Name (optional)")}
        {input("company", "Company (optional)")}
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Campaign (optional)</span>
          <select name="campaignId" defaultValue={values.campaignId} className={inputClass}>
            <option value="">No campaign</option>
            {campaigns.map((campaign) => (
              <option key={campaign.id} value={campaign.id}>
                {campaign.name}
              </option>
            ))}
          </select>
        </label>
        {input("source", "Source (optional)", "linkedin, partner, website")}
        {input("medium", "Medium (optional)", "social, referral, paid")}
        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Marketing consent</span>
          <select name="consentStatus" defaultValue={values.consentStatus} className={inputClass}>
            {Object.entries(CONSENT_NAMES).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {input(
          "consentSource",
          "Where the consent is recorded",
          "Signed form, email of 12 December",
        )}
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-medium">Labels from a tracked link</summary>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          {LINK_LABELS.map(([name, label]) => (
            <div key={name} className="contents">
              {input(name, label)}
            </div>
          ))}
        </div>
      </details>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      <div>
        <Button type="submit" disabled={pending}>
          {lead ? "Save changes" : "Add lead"}
        </Button>
      </div>
    </form>
  );
}
