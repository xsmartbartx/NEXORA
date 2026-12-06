import { describe, expect, it } from "vitest";
import {
  classifyStripeRevenueAdjustmentsForTenant,
  normalizeStripeCreditNote,
  normalizeStripeRefund,
} from "./stripe-revenue-adjustment-scanner";

const refund = (overrides: Record<string, unknown> = {}) => ({
  id: "re_123",
  charge: { id: "ch_123", invoice: "in_123" },
  status: "succeeded",
  amount: 450,
  currency: "USD",
  created: 1_790_000_000,
  metadata: { orgId: "org_untrusted" },
  ...overrides,
});

const creditNote = (overrides: Record<string, unknown> = {}) => ({
  id: "cn_123",
  invoice: "in_123",
  status: "issued",
  total: 700,
  currency: "USD",
  created: 1_790_000_100,
  metadata: { orgId: "org_untrusted" },
  ...overrides,
});

describe("Stripe revenue adjustment scanner normalization", () => {
  it("normalizes a refund only when its charge has a direct invoice relation", () => {
    expect(normalizeStripeRefund(refund())).toEqual({
      objectId: "re_123",
      adjustmentType: "refund",
      invoiceId: "in_123",
      status: "succeeded",
      amountMinor: 450,
      currency: "usd",
      occurredAt: new Date(1_790_000_000 * 1000),
    });
  });

  it("does not infer a refund invoice from metadata or an unexpanded charge ID", () => {
    expect(normalizeStripeRefund(refund({ charge: "ch_123" }))).toBeNull();
    expect(normalizeStripeRefund(refund({ charge: { id: "ch_123" }, metadata: { invoice: "in_123" } }))).toBeNull();
  });

  it("retains pending and non-success refund states as observations", () => {
    expect(normalizeStripeRefund(refund({ status: "pending" }))?.status).toBe("pending");
    expect(normalizeStripeRefund(refund({ status: "failed" }))?.status).toBe("failed");
    expect(normalizeStripeRefund(refund({ status: "canceled" }))?.status).toBe("canceled");
    expect(normalizeStripeRefund(refund({ status: "requires_action" }))?.status).toBe("requires_action");
  });

  it("rejects malformed refund monetary and temporal facts", () => {
    expect(normalizeStripeRefund(refund({ amount: -1 }))).toBeNull();
    expect(normalizeStripeRefund(refund({ currency: "US D" }))).toBeNull();
    expect(normalizeStripeRefund(refund({ created: 0 }))).toBeNull();
    expect(normalizeStripeRefund(refund({ status: "unknown" }))).toBeNull();
  });

  it("normalizes issued and void credit notes using the invoice relation", () => {
    expect(normalizeStripeCreditNote(creditNote())).toMatchObject({
      objectId: "cn_123",
      adjustmentType: "credit_note",
      invoiceId: "in_123",
      status: "issued",
      amountMinor: 700,
      currency: "usd",
    });
    expect(normalizeStripeCreditNote(creditNote({ status: "void" }))?.status).toBe("void");
  });

  it("rejects malformed credit notes and does not use metadata for invoice mapping", () => {
    expect(normalizeStripeCreditNote(creditNote({ invoice: null }))).toBeNull();
    expect(normalizeStripeCreditNote(creditNote({ total: -1 }))).toBeNull();
    expect(normalizeStripeCreditNote(creditNote({ status: "draft" }))).toBeNull();
    expect(normalizeStripeCreditNote(creditNote({ invoice: null, metadata: { invoice: "in_123" } }))).toBeNull();
  });
});

describe("Stripe adjustment tenant classification", () => {
  const validRefund = normalizeStripeRefund(refund())!;
  const validCreditNote = normalizeStripeCreditNote(creditNote())!;

  it("assigns adjustments only through a local invoice ledger mapping", () => {
    const result = classifyStripeRevenueAdjustmentsForTenant({
      orgId: "org_target",
      records: [validRefund, validCreditNote],
      mappings: [{ orgId: "org_target", invoiceId: "in_123", currency: "usd" }],
    });
    expect(result.items).toHaveLength(2);
    expect(result.skippedUnmappedCount).toBe(0);
  });

  it("does not assign other-tenant or unmapped invoices", () => {
    const result = classifyStripeRevenueAdjustmentsForTenant({
      orgId: "org_target",
      records: [validRefund, validCreditNote],
      mappings: [
        { orgId: "org_other", invoiceId: "in_123", currency: "usd" },
      ],
    });
    expect(result.items).toHaveLength(0);
    expect(result.skippedOtherTenantCount).toBe(2);
  });

  it("rejects currency mismatches and counts malformed records", () => {
    const result = classifyStripeRevenueAdjustmentsForTenant({
      orgId: "org_target",
      records: [validRefund, null],
      mappings: [{ orgId: "org_target", invoiceId: "in_123", currency: "eur" }],
    });
    expect(result.currencyMismatchCount).toBe(1);
    expect(result.rejectedCount).toBe(1);
  });

  it("does not allow Stripe metadata to act as a tenant mapping", () => {
    const metadataOnly = normalizeStripeCreditNote(creditNote({
      invoice: null,
      metadata: { orgId: "org_target", invoice: "in_123" },
    }));
    const result = classifyStripeRevenueAdjustmentsForTenant({
      orgId: "org_target",
      records: [metadataOnly],
      mappings: [],
    });
    expect(result.items).toHaveLength(0);
    expect(result.rejectedCount).toBe(1);
  });
});
