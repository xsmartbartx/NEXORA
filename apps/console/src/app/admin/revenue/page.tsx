import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireAdmin } from "@nexora/auth/server";
import { collect, collectRevenue, collectRevenueReport } from "@nexora/admin";
import { cn, Page, PageHeader } from "@nexora/ui";
import { AdminNav } from "../admin-nav";
import { money, percent } from "../control-center/format";
import { Section, Stat, TileBody } from "../control-center/panels";

export const metadata: Metadata = {
  title: "Admin — Revenue",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

function monthLabel(month: string): string {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T00:00:00Z`));
}

/** First column is the row's name; the rest are numbers. */
function Table({ head, rows }: Readonly<{ head: string[]; rows: ReactNode[][] }>) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-border text-xs text-muted-foreground">
          <tr>
            {head.map((label, index) => (
              <th
                key={label}
                className={cn("px-3 py-2 font-medium whitespace-nowrap", index > 0 && "text-right")}
              >
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map(([name, ...values]) => (
            <tr key={String(name)}>
              <th scope="row" className="px-3 py-2 font-normal whitespace-nowrap">
                {name}
              </th>
              {values.map((value, index) => (
                <td key={head[index + 1]} className="px-3 py-2 text-right font-mono tabular-nums">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function RevenuePage() {
  await requireAdmin();
  const [now, report] = await Promise.all([
    collect(collectRevenue, 20_000),
    collect(collectRevenueReport, 30_000),
  ]);

  return (
    <Page>
      <PageHeader
        eyebrow="NEXORA Staff"
        title="Revenue"
        description="Read live from Stripe. One customer is one Stripe customer, however many products they pay for; trials and free plans are not counted."
      />
      <AdminNav current="/admin/revenue" />

      <Section title="Now">
        <TileBody tile={now} label="MRR">
          {(revenue) => (
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="MRR" value={money(revenue.mrrCents)}>
                after percentage discounts
              </Stat>
              <Stat label="Paying customers" value={revenue.payingCustomers}>
                {revenue.activeSubscriptions} active subscription
                {revenue.activeSubscriptions === 1 ? "" : "s"}
              </Stat>
              <Stat
                label="Past due"
                value={revenue.pastDue}
                tone={revenue.pastDue > 0 ? "warn" : "good"}
              >
                payment failed, Stripe is retrying
              </Stat>
            </div>
          )}
        </TileBody>
      </Section>

      <TileBody tile={report} label="Revenue history">
        {({ months, cohorts, campaigns }) => {
          const longest = Math.max(0, ...cohorts.map((cohort) => cohort.retention.length));
          return (
            <>
              <Section
                title="By month"
                description="Months are in UTC; the current one runs up to now. Paid is USD invoices, before refunds and Stripe's fees."
              >
                <Table
                  head={["Month", "New", "Returned", "Lost", "Paying at the end", "Paid"]}
                  rows={months
                    .toReversed()
                    .map((m) => [
                      monthLabel(m.month),
                      m.newCustomers,
                      m.returned,
                      m.lost,
                      m.paying,
                      money(m.paidCents),
                    ])}
                />
              </Section>

              <Section
                title="Retention by first month"
                description="Of the customers who first paid in a month, how many were still paying at the end of that month (+0) and of each one after it."
              >
                {cohorts.length > 0 ? (
                  <Table
                    head={[
                      "First paid",
                      "Customers",
                      ...Array.from({ length: longest }, (_, index) => `+${index}`),
                    ]}
                    rows={cohorts.map((cohort) => [
                      monthLabel(cohort.month),
                      cohort.size,
                      ...Array.from({ length: longest }, (_, index) => {
                        const share = cohort.retention[index];
                        return share === undefined ? "" : percent(share * 100);
                      }),
                    ])}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No customer started paying in the last 12 months.
                  </p>
                )}
              </Section>

              <Section
                title="By campaign"
                description="The campaign link (utm_source / utm_medium / utm_campaign) the buyer's account was created from. Accounts from before this was recorded, and visits without such a link, are under “No campaign”."
              >
                {campaigns.length > 0 ? (
                  <Table
                    head={["Campaign", "Customers", "Paying now", "MRR"]}
                    rows={campaigns.map((c) => [
                      c.campaign ?? "No campaign",
                      c.customers,
                      c.payingNow,
                      money(c.mrrCents),
                    ])}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">No paying customers yet.</p>
                )}
              </Section>
            </>
          );
        }}
      </TileBody>
    </Page>
  );
}
