import { describe, expect, it } from "vitest";
import { buildRevenueReport, type SubscriptionHistory } from "./revenue";

const NOW = new Date("2026-12-22T12:00:00Z");
const at = (iso: string) => Date.parse(iso) / 1000;

const sub = (
  customer: string,
  start: string,
  extra: Partial<SubscriptionHistory> & { end?: string; cents?: number } = {},
): SubscriptionHistory => ({
  customer,
  status: extra.status ?? (extra.end ? "canceled" : "active"),
  start_date: at(start),
  ended_at: extra.end ? at(extra.end) : null,
  metadata: extra.metadata ?? {},
  discounts: extra.discounts,
  items: {
    data: [
      {
        quantity: 1,
        current_period_start: at("2026-11-05T00:00:00Z"),
        price: {
          currency: "usd",
          unit_amount: extra.cents ?? 2900,
          recurring: { interval: "month", interval_count: 1 },
        },
      },
    ],
  },
});

const lastMonths = (subscriptions: SubscriptionHistory[], count = 3) =>
  buildRevenueReport(subscriptions, [], NOW, count).months.map((m) => [
    m.month,
    m.newCustomers,
    m.returned,
    m.lost,
    m.paying,
  ]);

describe("buildRevenueReport months", () => {
  it("counts new, lost and paying customers", () => {
    expect(
      lastMonths([
        sub("old", "2026-01-10"),
        sub("left", "2026-10-02", { end: "2026-11-15" }),
        sub("short", "2026-11-03", { end: "2026-11-20" }),
        sub("new", "2026-12-01"),
      ]),
    ).toEqual([
      ["2026-10", 1, 0, 0, 2],
      ["2026-11", 1, 0, 2, 1],
      ["2026-12", 1, 0, 0, 2],
    ]);
  });

  it("counts a customer once, whatever they buy, and knows one who came back", () => {
    expect(
      lastMonths([
        sub("two", "2026-10-01"),
        sub("two", "2026-11-01"),
        sub("back", "2026-08-01", { end: "2026-10-10" }),
        sub("back", "2026-12-05"),
      ]),
    ).toEqual([
      ["2026-10", 1, 0, 1, 1],
      ["2026-11", 0, 0, 0, 1],
      ["2026-12", 0, 1, 0, 2],
    ]);
  });

  it("leaves out what never paid and ends an uncollectable plan where payment stopped", () => {
    expect(
      lastMonths([
        sub("abandoned", "2026-10-01", { status: "incomplete_expired" }),
        sub("free", "2026-10-01", { cents: 0 }),
        sub("coupon", "2026-10-01", { discounts: [{ coupon: { percent_off: 100 } }] }),
        sub("unpaid", "2026-10-05", { status: "unpaid" }),
      ]),
    ).toEqual([
      ["2026-10", 1, 0, 0, 1],
      ["2026-11", 0, 0, 1, 0],
      ["2026-12", 0, 0, 0, 0],
    ]);
  });

  it("puts paid USD invoices in the month they were paid", () => {
    const invoice = (paid: string | null, amount_paid: number, currency = "usd") => ({
      currency,
      amount_paid,
      status_transitions: { paid_at: paid === null ? null : at(paid) },
    });
    const { months } = buildRevenueReport(
      [],
      [
        invoice("2026-11-30T23:59:59Z", 2900),
        invoice("2026-12-01T00:00:00Z", 9900),
        invoice("2026-12-02T00:00:00Z", 100),
        invoice("2026-12-02T00:00:00Z", 5000, "eur"),
        invoice(null, 7000),
      ],
      NOW,
      2,
    );
    expect(months.map((m) => m.paidCents)).toEqual([2900, 10000]);
  });
});

describe("buildRevenueReport cohorts", () => {
  it("follows customers by first month, over complete months only", () => {
    const { cohorts } = buildRevenueReport(
      [
        sub("a", "2026-10-01"),
        sub("b", "2026-10-31", { end: "2026-11-10" }),
        sub("c", "2026-12-01"),
      ],
      [],
      NOW,
    );
    expect(cohorts).toEqual([
      { month: "2026-10", size: 2, retention: [1, 0.5] },
      { month: "2026-12", size: 1, retention: [] },
    ]);
  });
});

describe("buildRevenueReport campaigns", () => {
  it("credits a customer's whole revenue to the campaign of their account", () => {
    const launch = { orgId: "org_1", utm_source: "linkedin", utm_campaign: "launch" };
    const { campaigns } = buildRevenueReport(
      [
        sub("a", "2026-10-01", { metadata: launch }),
        sub("a", "2026-11-01", { metadata: { orgId: "org_1" }, cents: 9900 }),
        sub("b", "2026-10-01", { metadata: launch, end: "2026-11-01" }),
        sub("c", "2026-10-01"),
      ],
      [],
      NOW,
    );
    expect(campaigns).toEqual([
      { campaign: "linkedin / launch", customers: 2, payingNow: 1, mrrCents: 12800 },
      { campaign: null, customers: 1, payingNow: 1, mrrCents: 2900 },
    ]);
  });
});
