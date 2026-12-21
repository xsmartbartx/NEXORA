import type { Metadata } from "next";
import { requireOrg } from "@nexora/auth/server";
import { EXTERNALLY_ENFORCED_PRODUCT_IDS, getOrgPlan, PRODUCT_IDS } from "@nexora/billing";
import { getAllProducts } from "@nexora/registry";
import {
  countOrgEvents,
  countOrgEventsByDay,
  startOfCurrentBillingPeriod,
} from "@nexora/telemetry";
import { Page, PageHeader } from "@nexora/ui";
import { zeroFillDailySeries, type DayPoint } from "./series";

export const metadata: Metadata = {
  title: "Analytics",
};

const SERIES_DAYS = 14;

interface ProductAnalytics {
  productName: string;
  feature: string;
  limit: number | null;
  usedThisPeriod: number;
  series: DayPoint[];
}

// Data fetching is kept out of any JSX — see the same note on the Billing
// page (react-hooks/error-boundaries: a try/catch around JSX construction
// doesn't actually protect rendering, since React doesn't render synchronously).
async function loadAnalyticsData(orgId: string): Promise<ProductAnalytics[] | null> {
  try {
    // Products that enforce and count usage themselves (Vigilo, NeuraWall) report no
    // `<feature>.completed` events to Core, so a chart here would only ever read zero.
    const metered = PRODUCT_IDS.filter(
      (product) => !(EXTERNALLY_ENFORCED_PRODUCT_IDS as string[]).includes(product),
    );
    const plans = await Promise.all(metered.map((product) => getOrgPlan(orgId, product)));
    const limitsByFeature = new Map(plans.flatMap((plan) => Object.entries(plan.limits)));
    const products = getAllProducts();
    const periodStart = startOfCurrentBillingPeriod();
    const since = new Date(Date.now() - SERIES_DAYS * 24 * 60 * 60 * 1000);

    return await Promise.all(
      Array.from(limitsByFeature.entries()).map(async ([feature, limit]) => {
        const product = products.find((p) => feature.startsWith(`${p.slug}.`));
        const action = `${feature}.completed`;
        const [usedThisPeriod, dailyRows] = await Promise.all([
          countOrgEvents(orgId, action, periodStart),
          countOrgEventsByDay(orgId, action, since),
        ]);
        return {
          productName: product?.short_name ?? feature.split(".")[0],
          feature,
          limit,
          usedThisPeriod,
          series: zeroFillDailySeries(dailyRows, SERIES_DAYS),
        };
      }),
    );
  } catch {
    return null;
  }
}

export default async function AnalyticsPage() {
  const { orgId } = await requireOrg();
  const data = await loadAnalyticsData(orgId);

  return (
    <Page>
      <PageHeader
        title="Analytics"
        description={
          <>Usage per product over the last {SERIES_DAYS} days and in the current billing period.</>
        }
      />

      <div className="mt-8">
        {data === null ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
            Analytics can&rsquo;t be loaded right now. Try again in a minute.
          </div>
        ) : data.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
            Nothing meterable on your current plan yet.
          </div>
        ) : (
          <AnalyticsContent entries={data} />
        )}
      </div>
    </Page>
  );
}

function AnalyticsContent({ entries }: { entries: ProductAnalytics[] }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {entries.map((entry) => (
        <section key={entry.feature} className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-sm text-muted-foreground">{entry.productName}</h2>
          <p className="mt-2 text-[1.75rem] leading-8 font-semibold tracking-tight tabular-nums">
            {entry.usedThisPeriod.toLocaleString("en-US")}
            {entry.limit === null ? null : (
              <span className="text-base font-normal tracking-normal text-muted-foreground">
                {" "}
                of {entry.limit.toLocaleString("en-US")}
              </span>
            )}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            <span className="font-mono">{entry.feature}</span> this billing period
          </p>
          <DailyBars series={entry.series} />
        </section>
      ))}
    </div>
  );
}

const dayFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

function DailyBars({ series }: { series: DayPoint[] }) {
  const peak = Math.max(0, ...series.map((point) => point.count));
  const total = series.reduce((sum, point) => sum + point.count, 0);
  const label = (point: DayPoint | undefined) =>
    point ? dayFormat.format(new Date(point.day)) : "";
  return (
    <figure className="mt-5">
      <div
        role="img"
        aria-label={`${total} in the last ${series.length} days, ${peak} on the busiest day`}
        className="flex h-24 items-end gap-1 border-b border-border"
      >
        {series.map((point) => (
          // The full-height column is the hover target, so quiet days have a tooltip too.
          <div
            key={point.day}
            title={`${label(point)}: ${point.count}`}
            className="group flex h-full flex-1 items-end"
          >
            {point.count > 0 ? (
              <div
                className="w-full rounded-t-sm bg-nx-chart-1 group-hover:opacity-80"
                style={{ height: `${Math.max(4, (point.count / peak) * 100)}%` }}
              />
            ) : null}
          </div>
        ))}
      </div>
      <figcaption className="mt-2 flex justify-between text-xs text-muted-foreground tabular-nums">
        <span>{label(series[0])}</span>
        <span>{peak > 0 ? `Busiest day: ${peak.toLocaleString("en-US")}` : "No activity"}</span>
        <span>{label(series.at(-1))}</span>
      </figcaption>
    </figure>
  );
}
