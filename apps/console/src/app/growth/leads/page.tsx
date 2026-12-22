import type { Metadata } from "next";
import Link from "next/link";
import { requireOrg } from "@nexora/auth/server";
import { buttonVariants, Page, PageHeader, Section } from "@nexora/ui";
import { isLeadStage, LEAD_STAGES } from "@/lib/growth/leads";
import { listGrowthCampaigns } from "../actions";
import { listGrowthLeads } from "./actions";
import { LeadCard } from "./lead-card";
import { LeadForm } from "./lead-form";

export const metadata: Metadata = {
  title: "Growth leads",
};

const inputClass = "min-w-0 rounded-lg border border-border bg-background px-3 py-1.5 text-sm";

export default async function GrowthLeadsPage({ searchParams }: PageProps<"/growth/leads">) {
  await requireOrg();
  const { q, stage: wanted } = await searchParams;
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const stage = isLeadStage(wanted) ? wanted : null;
  const [{ leads, total, canDelete }, allCampaigns] = await Promise.all([
    listGrowthLeads({ search, stage }),
    listGrowthCampaigns(),
  ]);
  const campaigns = allCampaigns.map(({ id, name }) => ({ id, name }));
  const filtered = search !== "" || stage !== null;

  return (
    <Page>
      <PageHeader
        title="Leads"
        description={
          <>
            People interested in your products, where they came from and whether they agreed to
            marketing. Console never emails them. If an automation is connected on{" "}
            <Link href="/growth/integrations" className="text-link hover:underline">
              Integrations
            </Link>
            , it receives each change.
          </>
        }
      />

      <Section title="New lead">
        <div className="rounded-xl border border-border bg-card p-6">
          <LeadForm campaigns={campaigns} />
        </div>
      </Section>

      <Section
        title="Your leads"
        action={
          <span className="text-xs text-muted-foreground">
            {total > leads.length ? `Newest ${leads.length} of ${total}` : `${total} found`}
          </span>
        }
      >
        <form className="mb-4 flex flex-wrap gap-2">
          <input
            type="search"
            name="q"
            defaultValue={search}
            maxLength={100}
            placeholder="Name, email or company"
            aria-label="Search leads"
            className={`${inputClass} w-64`}
          />
          <select name="stage" defaultValue={stage ?? ""} aria-label="Stage" className={inputClass}>
            <option value="">All stages</option>
            {Object.entries(LEAD_STAGES).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
          <button type="submit" className={buttonVariants({ variant: "secondary", size: "sm" })}>
            Search
          </button>
          {filtered ? (
            <Link href="/growth/leads" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Show all
            </Link>
          ) : null}
        </form>
        {leads.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-8 text-center">
            <p className="font-medium">{filtered ? "No lead matches" : "No leads yet"}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {filtered ? "Try another name or stage." : "Add the first one using the form above."}
            </p>
          </div>
        ) : (
          <div className="grid gap-3">
            {leads.map((lead) => (
              <LeadCard key={lead.id} lead={lead} campaigns={campaigns} canDelete={canDelete} />
            ))}
          </div>
        )}
      </Section>
    </Page>
  );
}
