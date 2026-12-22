import type { Metadata } from "next";
import { requireOrg } from "@nexora/auth/server";
import { Badge, type BadgeVariant, buttonVariants, Page, PageHeader, Section } from "@nexora/ui";
import {
  CAMPAIGN_TRANSITIONS,
  campaignLink,
  type CampaignStatus,
  isCampaignStatus,
  LINK_CHANNELS,
} from "@/lib/growth/campaigns";
import { listGrowthCampaigns } from "../actions";
import { changeCampaignStatus, countCampaignResults } from "./actions";
import { CampaignForm } from "./campaign-form";
import { CopyLink } from "./copy-link";

export const metadata: Metadata = {
  title: "Growth campaigns",
};

type Campaign = Awaited<ReturnType<typeof listGrowthCampaigns>>[number];

const STATUS: Record<CampaignStatus, { name: string; action: string; variant: BadgeVariant }> = {
  draft: { name: "Draft", action: "Back to draft", variant: "neutral" },
  planned: { name: "Planned", action: "Mark as planned", variant: "brand" },
  active: { name: "Active", action: "Mark as active", variant: "success" },
  paused: { name: "Paused", action: "Pause", variant: "warning" },
  completed: { name: "Completed", action: "Complete", variant: "neutral" },
  archived: { name: "Archived", action: "Archive", variant: "neutral" },
};

const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

function period({ startsAt, endsAt }: Campaign): string {
  if (!startsAt && !endsAt) return "No dates set";
  const [start, end] = [startsAt, endsAt].map((date) => date && dateFormat.format(new Date(date)));
  if (!end) return `From ${start}`;
  return start ? `${start} – ${end}` : `Until ${end}`;
}

const amount = (campaign: Campaign) =>
  campaign.budgetCents === null ? "" : (campaign.budgetCents / 100).toFixed(2);

const plural = (total: number, one: string, many: string) => `${total} ${total === 1 ? one : many}`;

function CampaignCard({
  campaign,
  leads,
  content,
}: Readonly<{ campaign: Campaign; leads: number; content: number }>) {
  const { id, landingUrl, utmCampaign } = campaign;
  const status = isCampaignStatus(campaign.status) ? campaign.status : "draft";

  return (
    <article className="min-w-0 rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold break-words">{campaign.name}</h3>
          <p className="mt-1 text-sm break-words text-muted-foreground">{campaign.objective}</p>
        </div>
        <Badge variant={STATUS[status].variant}>{STATUS[status].name}</Badge>
      </div>
      <p className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs text-muted-foreground">
        <span>{period(campaign)}</span>
        <span>
          {campaign.budgetCents === null
            ? "No budget set"
            : `Budget ${amount(campaign)} ${campaign.currency}`}
        </span>
        <span>{plural(leads, "lead", "leads")}</span>
        <span>{plural(content, "content item", "content items")}</span>
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        {CAMPAIGN_TRANSITIONS[status].map((to) => (
          <form key={to} action={changeCampaignStatus}>
            <input type="hidden" name="campaignId" value={id} />
            <input type="hidden" name="from" value={status} />
            <input type="hidden" name="to" value={to} />
            <button type="submit" className={buttonVariants({ variant: "secondary", size: "sm" })}>
              {STATUS[to].action}
            </button>
          </form>
        ))}
      </div>

      <details className="mt-4 border-t border-border pt-4">
        <summary className="cursor-pointer text-sm font-medium">Tracked links</summary>
        {landingUrl ? (
          <ul className="mt-2 divide-y divide-border">
            {LINK_CHANNELS.map(({ name, source, medium }) => (
              <CopyLink
                key={source}
                channel={name}
                link={campaignLink(landingUrl, { source, medium, campaign: utmCampaign })}
              />
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">
            Add a landing page to the campaign to get its links. For your own links, use{" "}
            <code className="text-xs">utm_campaign={utmCampaign}</code>.
          </p>
        )}
      </details>
      <details className="mt-4 border-t border-border pt-4">
        <summary className="cursor-pointer text-sm font-medium">Edit campaign</summary>
        <div className="mt-4">
          <CampaignForm
            campaign={{
              id,
              values: {
                name: campaign.name,
                objective: campaign.objective,
                landingUrl: landingUrl ?? "",
                startsAt: campaign.startsAt?.slice(0, 10) ?? "",
                endsAt: campaign.endsAt?.slice(0, 10) ?? "",
                budget: amount(campaign),
                currency: campaign.currency,
              },
            }}
          />
        </div>
      </details>
    </article>
  );
}

export default async function GrowthCampaignsPage() {
  await requireOrg();
  const [campaigns, results] = await Promise.all([listGrowthCampaigns(), countCampaignResults()]);

  return (
    <Page>
      <PageHeader
        title="Campaigns"
        description="Plan a campaign, share its tracked links and follow its status. Changing a status here does not start ads, publish content or send messages."
      />

      <Section title="New campaign">
        <div className="rounded-xl border border-border bg-card p-6">
          <CampaignForm />
        </div>
      </Section>

      <Section
        title="Your campaigns"
        action={<span className="text-xs text-muted-foreground">{campaigns.length} total</span>}
      >
        {campaigns.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center">
            <p className="font-medium">No campaigns yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Create the first campaign using the form above.
            </p>
          </div>
        ) : (
          <div className="grid gap-3">
            {campaigns.map((campaign) => (
              <CampaignCard
                key={campaign.id}
                campaign={campaign}
                leads={results.leads.get(campaign.id) ?? 0}
                content={results.content.get(campaign.id) ?? 0}
              />
            ))}
          </div>
        )}
      </Section>
    </Page>
  );
}
