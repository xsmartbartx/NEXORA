import type { Metadata } from "next";
import { requireOrg } from "@nexora/auth/server";
import { getGrowthRevenueOverview } from "../actions";

export const metadata: Metadata = {
  title: "Revenue intelligence",
};

function formatMoney(amountPaidMinor: number | string, currency: string): string {
  try {
    const code = currency.toUpperCase();
    const fractionDigits =
      new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: code,
      }).resolvedOptions().maximumFractionDigits ?? 2;
    const minor = Number(amountPaidMinor);
    if (!Number.isSafeInteger(minor)) return `${amountPaidMinor} ${code} minor units`;
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
    }).format(minor / 10 ** fractionDigits);
  } catch {
    return `${amountPaidMinor} ${currency.toUpperCase()} minor units`;
  }
}

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <section className="rounded-xl border border-border bg-card p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-3 text-2xl font-semibold tracking-tight">{value}</p>
      <p className="mt-2 text-xs text-muted-foreground">{detail}</p>
    </section>
  );
}

export default async function GrowthRevenuePage() {
  await requireOrg();
  const revenue = await getGrowthRevenueOverview();

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-10">
      <p className="text-sm font-medium text-link">Growth Engine · G13</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight">Revenue intelligence</h1>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
        Verified Stripe invoice-paid events recorded for this organisation. Amounts are grouped by
        invoice currency and are not combined across currencies.
      </p>

      <section className="mt-8">
        <h2 className="font-semibold">Lifetime gross paid invoices</h2>
        {revenue.lifetime.length === 0 ? (
          <p className="mt-3 rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
            No invoice-paid events have been recorded yet. The ledger starts collecting verified
            Stripe invoice.paid events after migration 0020 is applied.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {revenue.lifetime.map((row) => (
              <Metric
                key={row.currency}
                label={row.currency.toUpperCase()}
                value={formatMoney(row.amountPaidMinor, row.currency)}
                detail={`${row.invoices} paid invoices · lifetime`}
              />
            ))}
          </div>
        )}
      </section>

      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="font-semibold">Last 30 days</h2>
          <span className="text-xs text-muted-foreground">
            Since{" "}
            {new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(
              new Date(revenue.periodStart),
            )}
          </span>
        </div>
        {revenue.last30Days.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No paid invoices in this period.</p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {revenue.last30Days.map((row) => (
              <Metric
                key={row.currency}
                label={row.currency.toUpperCase()}
                value={formatMoney(row.amountPaidMinor, row.currency)}
                detail={`${row.invoices} paid invoices · 30 days`}
              />
            ))}
          </div>
        )}
      </section>

      <section className="mt-8 rounded-xl border border-border bg-card p-6">
        <h2 className="font-semibold">Refunds and credit notes</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Adjustments are reported separately from gross invoices. Credit notes are not assumed to
          be cash refunds, and dispute outcomes are not netted into revenue.
        </p>
        {revenue.adjustments.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            No refund or credit-note adjustments recorded.
          </p>
        ) : (
          <div className="mt-4 divide-y divide-border">
            {revenue.adjustments.map((adjustment) => (
              <div
                key={`${adjustment.adjustmentType}-${adjustment.status}-${adjustment.currency}`}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="text-sm font-medium">
                    {adjustment.adjustmentType.replaceAll("_", " ")} · {adjustment.status}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {adjustment.count} records · {adjustment.currency.toUpperCase()}
                  </p>
                </div>
                <p className="text-sm font-semibold tabular-nums">
                  {formatMoney(adjustment.amountMinor, adjustment.currency)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mt-8 rounded-xl border border-border bg-card p-6">
        <h2 className="font-semibold">Recent paid invoices</h2>
        {revenue.recentInvoices.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">No invoice history is available.</p>
        ) : (
          <div className="mt-4 divide-y divide-border">
            {revenue.recentInvoices.map((invoice) => (
              <div
                key={invoice.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="text-sm font-medium">
                    {invoice.billingReason?.replaceAll("_", " ") ?? "Paid invoice"}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Intl.DateTimeFormat("en", {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(new Date(invoice.paidAt))}
                  </p>
                </div>
                <p className="text-sm font-semibold tabular-nums">
                  {formatMoney(invoice.amountPaidMinor, invoice.currency)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mt-8 rounded-xl border border-border bg-muted/30 p-5">
        <h2 className="text-sm font-semibold">Accounting boundaries</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            Amounts are gross paid invoice values, not net revenue or recognised accounting revenue.
          </li>
          <li>
            Refunds and credit notes are shown separately; disputes, tax and chargebacks are not yet
            reconciled.
          </li>
          <li>
            Invoices are grouped by their original currency; no foreign-exchange conversion is
            applied.
          </li>
          <li>
            CAC, LTV, campaign attribution and profitability are not calculated without trusted cost
            and customer-linkage data.
          </li>
        </ul>
      </section>
    </div>
  );
}
