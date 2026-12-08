import { describe, expect, it } from "vitest";
import {
  classifyStripeInvoicePageForTenant,
  normalizeStripePaidInvoice,
} from "./stripe-invoice-scanner";

const invoice = (overrides: Record<string, unknown> = {}) => ({
  id: "in_123",
  status: "paid",
  customer: "cus_123",
  subscription: "sub_123",
  amount_paid: 1250,
  currency: "USD",
  created: 1_790_000_000,
  status_transitions: { paid_at: 1_790_000_100 },
  billing_reason: "subscription_cycle",
  metadata: { orgId: "org_should_not_be_trusted" },
  ...overrides,
});

describe("Stripe paid invoice scanner normalization", () => {
  it("normalizes paid invoice facts without exposing customer or metadata fields", () => {
    expect(normalizeStripePaidInvoice(invoice())).toEqual({
      invoiceId: "in_123",
      subscriptionId: "sub_123",
      amountPaidMinor: 1250,
      currency: "usd",
      billingReason: "subscription_cycle",
      invoiceCreatedAt: new Date(1_790_000_000 * 1000),
      paidAt: new Date(1_790_000_100 * 1000),
    });
  });

  it("supports the current parent subscription-details reference shape", () => {
    expect(
      normalizeStripePaidInvoice(
        invoice({
          subscription: null,
          parent: { subscription_details: { subscription: "sub_parent" } },
        }),
      )?.subscriptionId,
    ).toBe("sub_parent");
  });

  it("rejects unpaid, incomplete and invalid monetary facts", () => {
    expect(normalizeStripePaidInvoice(invoice({ status: "open" }))).toBeNull();
    expect(normalizeStripePaidInvoice(invoice({ amount_paid: -1 }))).toBeNull();
    expect(normalizeStripePaidInvoice(invoice({ currency: "US D" }))).toBeNull();
    expect(normalizeStripePaidInvoice(invoice({ status_transitions: { paid_at: null } }))).toBeNull();
    expect(normalizeStripePaidInvoice(invoice({ subscription: null }))).toBeNull();
  });
});

describe("Stripe invoice tenant classification", () => {
  const mappings = [
    { orgId: "org_target", stripeSubscriptionId: "sub_123", stripeCustomerId: "cus_123" },
    { orgId: "org_other", stripeSubscriptionId: "sub_other", stripeCustomerId: "cus_other" },
  ];

  it("assigns invoices only through a matching persisted subscription and customer mapping", () => {
    const result = classifyStripeInvoicePageForTenant({
      orgId: "org_target",
      invoices: [
        invoice(),
        invoice({ id: "in_other", subscription: "sub_other", customer: "cus_other" }),
        invoice({ id: "in_bad_customer", customer: "cus_attacker" }),
        invoice({
          id: "in_unmapped",
          subscription: "sub_unknown",
          metadata: { orgId: "org_target" },
        }),
      ],
      mappings,
    });
    expect(result.items.map((item) => item.invoiceId)).toEqual(["in_123"]);
    expect(result.skippedOtherTenantCount).toBe(1);
    expect(result.customerMismatchCount).toBe(1);
    expect(result.skippedUnmappedCount).toBe(1);
  });

  it("does not use browser or Stripe metadata as a fallback tenant mapping", () => {
    const result = classifyStripeInvoicePageForTenant({
      orgId: "org_target",
      invoices: [invoice({ subscription: "sub_unmapped", metadata: { orgId: "org_target" } })],
      mappings: [],
    });
    expect(result.items).toHaveLength(0);
    expect(result.skippedUnmappedCount).toBe(1);
  });
});
