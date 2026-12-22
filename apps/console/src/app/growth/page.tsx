import type { Metadata } from "next";
import Link from "next/link";
import { requireOrg } from "@nexora/auth/server";
import { Page, PageHeader, Section, StatCard } from "@nexora/ui";
import { getGrowthAnalytics, getGrowthLeadLifecycleReport } from "./actions";

export const metadata: Metadata = {
  title: "Growth",
};

const GROUPS: { title: string; pages: [name: string, href: string, description: string][] }[] = [
  {
    title: "Run",
    pages: [
      ["Campaigns", "/growth/campaigns", "Plan campaigns and get a tracked link for each channel."],
      [
        "Content Studio",
        "/growth/content",
        "Write posts, articles and emails, with or without AI.",
      ],
      ["Approvals", "/growth/approvals", "Approve an exact version or ask for changes."],
      ["Leads", "/growth/leads", "Who is interested, where they came from and what happened next."],
    ],
  },
  {
    title: "Measure",
    pages: [
      ["Analytics", "/growth/analytics", "Campaigns, content, approvals and lead sources today."],
      ["Reports", "/growth/reports", "Weekly, monthly or any period, on demand or by email."],
      ["Experiments", "/growth/experiments", "Test an idea and record what it changed."],
    ],
  },
  {
    title: "Know your market",
    pages: [
      ["Products", "/growth/products", "Positioning and claims that AI drafts may use."],
      [
        "Customers",
        "/growth/customer-intelligence",
        "Segments, buyer personas and buying signals.",
      ],
      ["Product fit", "/growth/product-fit", "How well each product answers a segment's needs."],
      ["Strategy", "/growth/strategy", "Which product to offer to which segment, and why."],
    ],
  },
  {
    title: "Connect",
    pages: [
      ["Integrations", "/growth/integrations", "Report emails, and events for n8n and your CRM."],
    ],
  },
];

export default async function GrowthPage() {
  await requireOrg();
  const [{ campaigns, content, approvals }, { stages, total: leads }] = await Promise.all([
    getGrowthAnalytics(),
    getGrowthLeadLifecycleReport(),
  ]);
  const withStatus = (rows: { status: string; count: number }[], status: string) =>
    rows.find((row) => row.status === status)?.count ?? 0;
  const newLeads = stages.find(({ stage }) => stage === "new")?.leads ?? 0;

  return (
    <Page>
      <PageHeader
        title="Growth"
        description="Campaigns, content and leads in one place. Nothing is published or sent to your leads from here without a person's approval."
      />

      <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Active campaigns"
          value={withStatus(campaigns.byStatus, "active")}
          note={`${campaigns.total} in total`}
        />
        <StatCard
          label="Waiting for approval"
          value={approvals.pending}
          note={
            approvals.pending > 0 ? (
              <Link href="/growth/approvals" className="text-link hover:underline">
                Review
              </Link>
            ) : (
              "Nothing to review"
            )
          }
        />
        <StatCard
          label="Approved content"
          value={withStatus(content.byStatus, "approved")}
          note={`${withStatus(content.byStatus, "draft")} in draft`}
        />
        <StatCard label="New leads" value={newLeads} note={`${leads} in total`} />
      </div>

      {GROUPS.map(({ title, pages }) => (
        <Section key={title} title={title}>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {pages.map(([name, href, description]) => (
              <Link
                key={href}
                href={href}
                className="rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/50"
              >
                <h3 className="font-semibold">{name}</h3>
                <p className="mt-2 text-sm text-muted-foreground">{description}</p>
              </Link>
            ))}
          </div>
        </Section>
      ))}
    </Page>
  );
}
