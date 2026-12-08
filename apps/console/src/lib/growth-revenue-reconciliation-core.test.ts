import { describe, expect, it } from "vitest";
import { reconcileGrowthRevenue } from "./growth-revenue-reconciliation-core";

describe("Growth revenue reconciliation", () => {
  it("nets only succeeded refunds against matched invoices in the same currency", () => {
    const result = reconcileGrowthRevenue(
      [{ invoiceId: "in_1", amountPaidMinor: 10_000, currency: "usd" }],
      [
        { invoiceId: "in_1", adjustmentType: "refund", status: "succeeded", amountMinor: 2_500, currency: "usd" },
        { invoiceId: "in_1", adjustmentType: "refund", status: "pending", amountMinor: 500, currency: "usd" },
      ],
    );

    expect(result.currencies[0]).toMatchObject({
      grossPaidMinor: 10_000,
      succeededRefundMinor: 2_500,
      pendingRefundMinor: 500,
      netCashCollectedMinor: 7_500,
    });
  });

  it("keeps credit notes and disputes separate from net cash", () => {
    const result = reconcileGrowthRevenue(
      [{ invoiceId: "in_1", amountPaidMinor: 10_000, currency: "eur" }],
      [
        { invoiceId: "in_1", adjustmentType: "credit_note", status: "issued", amountMinor: 1_000, currency: "eur" },
        { invoiceId: "in_1", adjustmentType: "dispute", status: "lost", amountMinor: 2_000, currency: "eur" },
      ],
    );

    expect(result.currencies[0]).toMatchObject({
      netCashCollectedMinor: 10_000,
      issuedCreditNoteMinor: 1_000,
      disputeAmountMinor: 2_000,
      disputeCount: 1,
    });
  });

  it("does not net unmatched or cross-currency adjustments", () => {
    const result = reconcileGrowthRevenue(
      [{ invoiceId: "in_1", amountPaidMinor: 10_000, currency: "usd" }],
      [
        { invoiceId: "in_missing", adjustmentType: "refund", status: "succeeded", amountMinor: 2_000, currency: "usd" },
        { invoiceId: "in_1", adjustmentType: "refund", status: "succeeded", amountMinor: 1_000, currency: "eur" },
      ],
    );

    expect(result.unassignedAdjustmentCount).toBe(2);
    expect(result.currencies.find((item) => item.currency === "usd")).toMatchObject({
      netCashCollectedMinor: 10_000,
      unassignedAdjustmentMinor: 2_000,
    });
    expect(result.currencies.find((item) => item.currency === "eur")).toMatchObject({
      succeededRefundMinor: 0,
      unassignedAdjustmentMinor: 1_000,
    });
  });

  it("uses prior-period invoices only to validate refunds, not to inflate period gross", () => {
    const result = reconcileGrowthRevenue(
      [{ invoiceId: "in_old", amountPaidMinor: 9_000, currency: "usd", includeInGross: false }],
      [{ invoiceId: "in_old", adjustmentType: "refund", status: "succeeded", amountMinor: 1_000, currency: "usd" }],
    );

    expect(result.invoiceCount).toBe(0);
    expect(result.currencies[0]).toMatchObject({
      grossPaidMinor: 0,
      succeededRefundMinor: 1_000,
      netCashCollectedMinor: -1_000,
    });
  });

  it("does not represent an empty ledger as verified zero revenue", () => {
    expect(reconcileGrowthRevenue([], [])).toMatchObject({
      quality: "unavailable",
      sourceCoverage: "not_certified",
      currencies: [],
    });
  });

  it("rejects unsafe integer amounts and duplicate invoices", () => {
    expect(() => reconcileGrowthRevenue(
      [{ invoiceId: "in_1", amountPaidMinor: Number.MAX_SAFE_INTEGER + 1, currency: "usd" }],
      [],
    )).toThrow("Invalid verified invoice row");
    expect(() => reconcileGrowthRevenue(
      [
        { invoiceId: "in_1", amountPaidMinor: 100, currency: "usd" },
        { invoiceId: "in_1", amountPaidMinor: 100, currency: "usd" },
      ],
      [],
    )).toThrow("Duplicate invoice");
  });
  it("keeps ambiguous refund states separate and does not subtract them from net cash", () => {
    const result = reconcileGrowthRevenue(
      [{ invoiceId: "in_1", amountPaidMinor: 10_000, currency: "usd" }],
      [
        {
          invoiceId: "in_1",
          adjustmentType: "refund",
          status: "ambiguous",
          amountMinor: 2_000,
          currency: "usd",
        },
      ],
    );

    expect(result.currencies[0]).toMatchObject({
      grossPaidMinor: 10_000,
      succeededRefundMinor: 0,
      ambiguousRefundMinor: 2_000,
      ambiguousRefundCount: 1,
      netCashCollectedMinor: 10_000,
    });
  });

});
