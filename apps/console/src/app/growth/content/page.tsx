import type { Metadata } from "next";
import { requireOrg } from "@nexora/auth/server";
import { buttonVariants, Page, PageHeader, Section } from "@nexora/ui";
import {
  createGrowthContentDraftFromForm,
  listGrowthCampaigns,
  listGrowthContentItems,
} from "../actions";
import { AiDraftForm } from "./ai-draft-form";
import { ContentCard } from "./content-card";
import { ContentFields, SourcesField, TextField } from "./content-fields";

export const metadata: Metadata = {
  title: "Growth Content Studio",
};

const formClass = "grid gap-4 rounded-xl border border-border bg-card p-6";

export default async function GrowthContentPage() {
  await requireOrg();
  const [campaigns, items] = await Promise.all([listGrowthCampaigns(), listGrowthContentItems()]);

  return (
    <Page>
      <PageHeader
        title="Content Studio"
        description="Write drafts, improve them version by version and send them for approval. Nothing is published from here."
      />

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
