import { CAMPAIGN_KEYS, parseCampaignSource } from "@nexora/auth/campaign-source";
import { getStripeClient, isStripeConfigured } from "@nexora/billing";
import { summarizeSubscriptions, type SubscriptionLike } from "./business";
import { NotConnected } from "./result";

/** The fields of a Stripe subscription the history is built from (times in Unix seconds). */
export interface SubscriptionHistory extends SubscriptionLike {
  status: string;
  start_date: number;
  ended_at: number | null;
  metadata: Record<string, string>;
  items: {
    data: (SubscriptionLike["items"]["data"][number] & { current_period_start: number })[];
  };
}

export interface PaidInvoice {
  currency: string;
  amount_paid: number;
  status_transitions: { paid_at: number | null };
}

export interface RevenueMonth {
  /** `YYYY-MM`, UTC. */
  month: string;
  /** Paid for the first time this month. */
  newCustomers: number;
  /** Paid in an earlier month, stopped, and came back. */
  returned: number;
  /** Had been paying and no longer were at the end of the month. */
  lost: number;
  /** Paying at the end of the month (or now, for the current one). */
  paying: number;
  /** USD invoices paid in the month, before refunds and Stripe's fees. */
  paidCents: number;
}

export interface Cohort {
  /** Month of the customers' first payment. */
  month: string;
  size: number;
  /** Share still paying at the end of that month, the next one, and so on; complete months only. */
  retention: number[];
}

export interface CampaignRevenue {
  /** "linkedin / social / launch", or null when the account came with no campaign. */
  campaign: string | null;
  customers: number;
  payingNow: number;
  mrrCents: number;
}

export interface RevenueReport {
  months: RevenueMonth[];
  cohorts: Cohort[];
  campaigns: CampaignRevenue[];
}

const monthStart = (at: Date, offset = 0) =>
  Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + offset, 1);
const monthName = (ms: number) => new Date(ms).toISOString().slice(0, 7);

/** When a subscription paid for access: [from, until), or null if it never did. */
function paidInterval(subscription: SubscriptionHistory): [from: number, until: number] | null {
  const { status, start_date, ended_at, items } = subscription;
  if (["incomplete", "incomplete_expired", "trialing"].includes(status)) return null;
  // Free of charge (a 100% coupon, a zero price) is not revenue.
  if (summarizeSubscriptions([subscription], 0).mrrCents === 0) return null;
  const start = start_date * 1000;
  if (ended_at !== null) return [start, ended_at * 1000];
  // Stripe gave up collecting: paid only up to the period it could not charge.
  if (status === "unpaid" || status === "paused") {
    return [start, (items.data[0]?.current_period_start ?? start_date) * 1000];
  }
  return [start, Infinity];
}

const customerId = ({ customer }: SubscriptionLike) =>
  typeof customer === "string" ? customer : customer.id;

function campaignOf(subscriptions: SubscriptionHistory[]): string | null {
  const first = [...subscriptions].sort((a, b) => a.start_date - b.start_date);
  for (const { metadata } of first) {
    const source = parseCampaignSource(metadata);
    if (source) return CAMPAIGN_KEYS.flatMap((key) => source[key] ?? []).join(" / ");
  }
  return null;
}

/**
 * New, lost and returning customers by month, retention by first month, and
 * revenue by campaign. A customer is one Stripe customer, however many products
 * they pay for. A campaign gets the customer's whole revenue: it is the one
 * their account was created from, not every one they saw.
 */
export function buildRevenueReport(
  subscriptions: SubscriptionHistory[],
  invoices: PaidInvoice[],
  now: Date,
  monthCount = 12,
): RevenueReport {
  const customers = new Map<
    string,
    { subscriptions: SubscriptionHistory[]; paid: [number, number][] }
  >();
  for (const subscription of subscriptions) {
    const interval = paidInterval(subscription);
    if (!interval) continue;
    const id = customerId(subscription);
    const customer = customers.get(id) ?? { subscriptions: [], paid: [] };
    customer.subscriptions.push(subscription);
    customer.paid.push(interval);
    customers.set(id, customer);
  }
  const all = [...customers.values()].map((customer) => ({
    ...customer,
    first: Math.min(...customer.paid.map(([from]) => from)),
    /** Paying just before `at`, so a month's end does not count what starts the next one. */
    payingUntil: (at: number) => customer.paid.some(([from, until]) => from < at && until >= at),
  }));

  const months = Array.from({ length: monthCount }, (_, index): RevenueMonth => {
    const start = monthStart(now, index - monthCount + 1);
    const end = Math.min(monthStart(now, index - monthCount + 2), now.getTime());
    const joined = all.filter(({ first }) => first >= start && first < end);
    const before = all.filter((customer) => customer.payingUntil(start));
    const paying = all.filter((customer) => customer.payingUntil(end));
    return {
      month: monthName(start),
      newCustomers: joined.length,
      returned: paying.filter((c) => c.first < start && !before.includes(c)).length,
      lost: [...before, ...joined].filter((c) => !paying.includes(c)).length,
      paying: paying.length,
      paidCents: invoices
        .filter(({ currency, status_transitions: { paid_at } }) => {
          const paidAt = (paid_at ?? -1) * 1000;
          return currency === "usd" && paidAt >= start && paidAt < end;
        })
        .reduce((sum, invoice) => sum + invoice.amount_paid, 0),
    };
  });

  const cohorts = months
    .filter(({ newCustomers }) => newCustomers > 0)
    .map(({ month }): Cohort => {
      const start = new Date(`${month}-01T00:00:00Z`);
      const members = all.filter(({ first }) => monthName(first) === month);
      const retention: number[] = [];
      for (let offset = 1; monthStart(start, offset) <= now.getTime(); offset += 1) {
        const end = monthStart(start, offset);
        retention.push(members.filter((c) => c.payingUntil(end)).length / members.length);
      }
      return { month, size: members.length, retention };
    });

  const named = all.map((customer) => ({
    ...customer,
    campaign: campaignOf(customer.subscriptions),
  }));
  const campaigns = [...new Set(named.map((c) => c.campaign))].map((campaign): CampaignRevenue => {
    const group = named.filter((c) => c.campaign === campaign);
    const active = group.flatMap((c) => c.subscriptions.filter((s) => s.status === "active"));
    return {
      campaign,
      customers: group.length,
      payingNow: group.filter((c) => c.payingUntil(now.getTime())).length,
      mrrCents: summarizeSubscriptions(active, 0).mrrCents,
    };
  });
  campaigns.sort((a, b) => b.mrrCents - a.mrrCents || b.customers - a.customers);

  return { months, cohorts, campaigns };
}

/** Live from Stripe, like MRR (`collectRevenue`): the local table keeps neither prices nor when a plan ended. */
export async function collectRevenueReport(now: Date = new Date()): Promise<RevenueReport> {
  if (!isStripeConfigured()) throw new NotConnected("Stripe", "Set STRIPE_SECRET_KEY.");
  const stripe = getStripeClient();
  const [subscriptions, invoices] = await Promise.all([
    stripe.subscriptions
      .list({ status: "all", limit: 100, expand: ["data.discounts"] })
      .autoPagingToArray({ limit: 10_000 }),
    // Created a little before the first month: an invoice can be paid later than it was made.
    stripe.invoices
      .list({ status: "paid", limit: 100, created: { gte: monthStart(now, -13) / 1000 } })
      .autoPagingToArray({ limit: 10_000 }),
  ]);
  return buildRevenueReport(subscriptions as unknown as SubscriptionHistory[], invoices, now);
}
