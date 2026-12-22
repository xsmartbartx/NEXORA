import type { Metadata } from "next";
import { requireOrg } from "@nexora/auth/server";
import { Badge, buttonVariants, Page, PageHeader, Section } from "@nexora/ui";
import { publishingPlan } from "@/lib/growth/content-plan";
import {
  createGrowthContentDraftFromForm,
  listGrowthCampaigns,
  listGrowthContentItems,
} from "../actions";
import { AiDraftForm } from "./ai-draft-form";
import { CONTENT_STATUS, ContentCard } from "./content-card";
import { CHANNELS, ContentFields, SourcesField, TextField } from "./content-fields";

export const metadata: Metadata = {
  title: "Growth Content Studio",
};

const dayFormat = new Intl.DateTimeFormat("en", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const formClass = "grid gap-4 rounded-xl border border-border bg-card p-6";

export default async function GrowthContentPage() {
  await requireOrg();
  const [campaigns, items] = await Promise.all([listGrowthCampaigns(), listGrowthContentItems()]);

  const plan = publishingPlan(items, new Date().toISOString().slice(0, 10));

  return (
    <Page>
      <PageHeader
        title="Content Studio"
        description="Write drafts, improve them version by version and send them for approval. Nothing is published from here."
      />

      {plan.length > 0 ? (
        <Section
          title="Publishing plan"
          description="A reminder for people. Nothing goes out by itself on the planned day."
        >
          <ul className="divide-y divide-border rounded-xl border border-border bg-card px-5">
            {plan.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm"
              >
                <span className="w-28 shrink-0 tabular-nums">
                  {dayFormat.format(new Date(item.plannedFor))}
                </span>
                <span className="min-w-0 flex-1 font-medium break-words">
                  {item.title}
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    · {CHANNELS[item.channel]}
                  </span>
                </span>
                {item.late ? <Badge variant="warning">Day passed</Badge> : null}
                <Badge variant={CONTENT_STATUS[item.status]?.variant}>
                  {CONTENT_STATUS[item.status]?.name}
                </Badge>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section
        title="Draft with AI"
        description="The AI writes version 1 from your brief. It goes through the same approval as any other text."
      >
        <AiDraftForm className={formClass}>
          <ContentFields campaigns={campaigns} />
          <TextField
            label="Brief"
            name="brief"
            required
            maxLength={8000}
            rows={6}
            placeholder="Audience, goal, key message, facts to use and what the reader should do next."
          />
        </AiDraftForm>
      </Section>

      <Section title="Write it yourself">
        <form action={createGrowthContentDraftFromForm} className={formClass}>
          <ContentFields campaigns={campaigns} />
          <TextField label="Text" name="body" required maxLength={50_000} rows={10} />
          <SourcesField />
          <div>
            <button type="submit" className={buttonVariants()}>
              Save draft
            </button>
          </div>
        </form>
      </Section>

      <Section
        title="Your content"
        action={<span className="text-xs text-muted-foreground">{items.length} total</span>}
      >
        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center">
            <p className="font-medium">No content yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Drafts appear here with their checks, sources and approval status.
            </p>
          </div>
        ) : (
          <div className="grid gap-3">
            {items.map((item) => (
              <ContentCard key={item.id} item={item} />
            ))}
          </div>
        )}
      </Section>
    </Page>
  );
}
