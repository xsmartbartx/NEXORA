import { Badge, type BadgeVariant, buttonVariants } from "@nexora/ui";
import {
  CONSENT_NAMES,
  type ConsentStatus,
  LEAD_FIELDS,
  LEAD_STAGES,
  type LeadFormValues,
  type LeadStage,
  TOUCHPOINT_NAMES,
  type TouchpointType,
} from "@/lib/growth/leads";
import {
  deleteGrowthLead,
  type LeadHistoryEntry,
  type listGrowthLeads,
  recordGrowthLeadTouchpoint,
  updateGrowthLeadStage,
} from "./actions";
import { LeadForm } from "./lead-form";

type Lead = Awaited<ReturnType<typeof listGrowthLeads>>["leads"][number];

const STAGE_VARIANTS: Record<LeadStage, BadgeVariant> = {
  new: "brand",
  contacted: "neutral",
  qualified: "warning",
  customer: "success",
  disqualified: "neutral",
};

const smallButton = buttonVariants({ variant: "secondary", size: "sm" });
const smallInput = "min-w-0 rounded-lg border border-border bg-background px-3 py-1.5 text-sm";

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

function describe({ kind, value, source }: LeadHistoryEntry): string {
  if (kind === "edit") return "Details edited";
  if (kind === "stage") return `Stage set to ${LEAD_STAGES[value as LeadStage] ?? value}`;
  const name =
    value === "lead_created" ? "Lead added" : (TOUCHPOINT_NAMES[value as TouchpointType] ?? value);
  return source ? `${name} (${source})` : `${name}`;
}

export function LeadCard({
  lead,
  campaigns,
  canDelete,
}: Readonly<{ lead: Lead; campaigns: { id: string; name: string }[]; canDelete: boolean }>) {
  const leadId = <input type="hidden" name="leadId" value={lead.id} />;
  const stage = lead.stage as LeadStage;
  const campaign = campaigns.find(({ id }) => id === lead.campaignId)?.name ?? lead.utmCampaign;
  const origin = [lead.source ?? lead.utmSource, lead.medium ?? lead.utmMedium, campaign];
  const values = Object.fromEntries(
    Object.keys(LEAD_FIELDS).map((field) => [field, lead[field as keyof LeadFormValues] ?? ""]),
  ) as LeadFormValues;

  return (
    <article className="min-w-0 rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold break-words">{lead.name ?? lead.email}</h3>
          <p className="mt-1 text-sm break-words text-muted-foreground">
            {[lead.name ? lead.email : null, lead.company].filter(Boolean).join(" · ")}
          </p>
        </div>
        <Badge variant={STAGE_VARIANTS[stage]}>{LEAD_STAGES[stage]}</Badge>
      </div>
      <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-muted-foreground">
        <span>Added {dateFormat.format(lead.createdAt)}</span>
        <span>From {origin.filter(Boolean).join(" / ") || "an unknown source"}</span>
        <span>
          Marketing consent: {CONSENT_NAMES[lead.consentStatus as ConsentStatus]}
          {lead.consentAt ? `, ${dateFormat.format(lead.consentAt)}` : null}
        </span>
      </p>

      <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3">
        {/* The key remounts the form after a save: React resets a <select> to its first default. */}
        <form key={stage} action={updateGrowthLeadStage} className="flex flex-wrap gap-2">
          {leadId}
          <select
            name="stage"
            defaultValue={stage}
            aria-label={`Stage of ${lead.email}`}
            className={smallInput}
          >
            {Object.entries(LEAD_STAGES).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
          <button type="submit" className={smallButton}>
            Set stage
          </button>
        </form>
        <form action={recordGrowthLeadTouchpoint} className="flex flex-wrap gap-2">
          {leadId}
          <select
            name="touchpointType"
            defaultValue="sales_conversation"
            aria-label={`Contact with ${lead.email}`}
            className={smallInput}
          >
            {Object.entries(TOUCHPOINT_NAMES).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
          <input
            name="source"
            maxLength={LEAD_FIELDS.source}
            placeholder="Where, e.g. phone"
            aria-label="Where the contact took place"
            className={`${smallInput} w-40`}
          />
          <button type="submit" className={smallButton}>
            Add contact
          </button>
        </form>
      </div>

      <details className="mt-4 border-t border-border pt-4">
        <summary className="cursor-pointer text-sm font-medium">
          History ({lead.history.length})
        </summary>
        <ol className="mt-3 grid gap-2 text-sm">
          {lead.history.map((entry, index) => (
            <li key={index} className="flex gap-3">
              <span className="w-28 shrink-0 text-muted-foreground">
                {dateFormat.format(new Date(entry.at))}
              </span>
              <span className="min-w-0 break-words">{describe(entry)}</span>
            </li>
          ))}
        </ol>
      </details>
      <details className="mt-4 border-t border-border pt-4">
        <summary className="cursor-pointer text-sm font-medium">Edit lead</summary>
        <div className="mt-4">
          <LeadForm campaigns={campaigns} lead={{ id: lead.id, values }} />
        </div>
        {canDelete ? (
          <form
            action={deleteGrowthLead}
            className="mt-6 flex flex-wrap items-center gap-3 border-t border-border pt-4"
          >
            {leadId}
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" required />
              Delete this lead and its history. This cannot be undone.
            </label>
            <button
              type="submit"
              className={buttonVariants({ variant: "destructive", size: "sm" })}
            >
              Delete lead
            </button>
          </form>
        ) : null}
      </details>
    </article>
  );
}
