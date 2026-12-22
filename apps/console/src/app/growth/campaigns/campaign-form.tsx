"use client";

import { useActionState } from "react";
import { Button } from "@nexora/ui";
import type { CampaignFormValues } from "@/lib/growth/campaigns";
import { saveCampaign, type CampaignFormState } from "./actions";

const initialState: CampaignFormState = { error: null, saves: 0 };

const EMPTY: CampaignFormValues = {
  name: "",
  objective: "",
  landingUrl: "",
  startsAt: "",
  endsAt: "",
  budget: "",
  currency: "USD",
};

const inputClass = "min-w-0 rounded-lg border border-border bg-background px-3 py-2";

/** Creates a campaign, or edits the one in `campaign`. */
export function CampaignForm({
  campaign,
}: Readonly<{ campaign?: { id: string; values: CampaignFormValues } }>) {
  const [state, formAction, pending] = useActionState(saveCampaign, initialState);
  const values = state.values ?? campaign?.values ?? EMPTY;

  return (
    // Remounted when the values change: React empties the fields after each submission.
    <form
      key={JSON.stringify([state.saves, values])}
      action={formAction}
      className="grid gap-4 md:grid-cols-2"
    >
      {campaign ? <input type="hidden" name="campaignId" value={campaign.id} /> : null}
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Name</span>
        <input
          name="name"
          required
          maxLength={160}
          defaultValue={values.name}
          className={inputClass}
          placeholder="Q1 product launch"
        />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Objective</span>
        <input
          name="objective"
          required
          maxLength={2000}
          defaultValue={values.objective}
          className={inputClass}
          placeholder="Increase qualified product sign-ups"
        />
      </label>
      <label className="grid gap-1.5 text-sm md:col-span-2">
        <span className="font-medium">Landing page (optional)</span>
        <input
          name="landingUrl"
          type="url"
          maxLength={2000}
          defaultValue={values.landingUrl}
          className={inputClass}
          placeholder="https://example.com/launch"
        />
        <span className="text-xs text-muted-foreground">
          The page your posts and ads link to. The campaign then gets a tracked link for each
          channel.
        </span>
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Start date (optional)</span>
        <input name="startsAt" type="date" defaultValue={values.startsAt} className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">End date (optional)</span>
        <input name="endsAt" type="date" defaultValue={values.endsAt} className={inputClass} />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Budget (optional)</span>
        <input
          name="budget"
          inputMode="decimal"
          maxLength={20}
          defaultValue={values.budget}
          className={inputClass}
          placeholder="1200.50"
        />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Currency</span>
        <input
          name="currency"
          required
          minLength={3}
          maxLength={3}
          defaultValue={values.currency}
          className={`${inputClass} uppercase`}
        />
      </label>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive md:col-span-2">
          {state.error}
        </p>
      ) : null}
      <div className="md:col-span-2">
        <Button type="submit" disabled={pending}>
          {campaign ? "Save changes" : "Create campaign"}
        </Button>
      </div>
    </form>
  );
}
