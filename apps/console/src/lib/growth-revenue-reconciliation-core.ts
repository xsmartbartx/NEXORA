export type RevenueInvoiceInput = {
  invoiceId: string;
  amountPaidMinor: number;
  currency: string;
  /** False only for verified invoice rows loaded solely to validate an adjustment reference. */
  includeInGross?: boolean;
};

export type RevenueAdjustmentInput = {
  invoiceId: string;
  adjustmentType: string;
  status: string;
  amountMinor: number;
  currency: string;
};

export type RevenueCurrencyReconciliation = {
  currency: string;
  grossPaidMinor: number;
  succeededRefundMinor: number;
  pendingRefundMinor: number;
  ambiguousRefundMinor: number;
  ambiguousRefundCount: number;
  netCashCollectedMinor: number;
  issuedCreditNoteMinor: number;
  disputeAmountMinor: number;
  disputeCount: number;
  unassignedAdjustmentMinor: number;
  unassignedAdjustmentCount: number;
};

export type RevenueReconciliationResult = {
  quality: "provisional" | "unavailable";
  sourceCoverage: "not_certified";
  currencies: RevenueCurrencyReconciliation[];
  invoiceCount: number;
  adjustmentCount: number;
  unassignedAdjustmentCount: number;
};

/**
 * Reconciles only adjustments that point to an invoice in the same tenant's
 * verified paid-invoice ledger and use that invoice's currency. No FX conversion
 * or cross-currency netting is performed.
 */
export function reconcileGrowthRevenue(
  invoices: RevenueInvoiceInput[],
  adjustments: RevenueAdjustmentInput[],
): RevenueReconciliationResult {
  const buckets = new Map<string, RevenueCurrencyReconciliation>();
  const invoiceCurrencies = new Map<string, string>();

  for (const invoice of invoices) {
    if (
      !invoice.invoiceId ||
      !Number.isSafeInteger(invoice.amountPaidMinor) ||
      invoice.amountPaidMinor < 0 ||
      !/^[a-z]{3}$/.test(invoice.currency)
    ) {
      throw new Error("Invalid verified invoice row");
    }
    if (invoiceCurrencies.has(invoice.invoiceId)) {
      throw new Error("Duplicate invoice in reconciliation input");
    }
    invoiceCurrencies.set(invoice.invoiceId, invoice.currency);
    if (invoice.includeInGross !== false) {
      const bucket = getBucket(buckets, invoice.currency);
      bucket.grossPaidMinor += invoice.amountPaidMinor;
    }
  }

  let unassignedAdjustmentCount = 0;
  for (const adjustment of adjustments) {
    if (
      !adjustment.invoiceId ||
      !Number.isSafeInteger(adjustment.amountMinor) ||
      adjustment.amountMinor < 0 ||
      !/^[a-z]{3}$/.test(adjustment.currency)
    ) {
      throw new Error("Invalid revenue adjustment row");
    }

    if (!["refund", "credit_note", "dispute"].includes(adjustment.adjustmentType)) {
      throw new Error("Unsupported revenue adjustment type");
    }
    if (!["succeeded", "pending", "ambiguous", "won", "lost", "closed", "issued", "void"].includes(adjustment.status)) {
      throw new Error("Unsupported revenue adjustment status");
    }

    const bucket = getBucket(buckets, adjustment.currency);
    const invoiceCurrency = invoiceCurrencies.get(adjustment.invoiceId);
    if (!invoiceCurrency || invoiceCurrency !== adjustment.currency) {
      bucket.unassignedAdjustmentMinor += adjustment.amountMinor;
      bucket.unassignedAdjustmentCount += 1;
      unassignedAdjustmentCount += 1;
      continue;
    }

    switch (adjustment.adjustmentType) {
      case "refund":
        if (adjustment.status === "succeeded") {
          bucket.succeededRefundMinor += adjustment.amountMinor;
        } else if (adjustment.status === "pending") {
          bucket.pendingRefundMinor += adjustment.amountMinor;
        } else if (adjustment.status === "ambiguous") {
          bucket.ambiguousRefundMinor += adjustment.amountMinor;
          bucket.ambiguousRefundCount += 1;
        }
        break;
      case "credit_note":
        if (adjustment.status === "issued") {
          bucket.issuedCreditNoteMinor += adjustment.amountMinor;
        }
        break;
      case "dispute":
        bucket.disputeAmountMinor += adjustment.amountMinor;
        bucket.disputeCount += 1;
        break;
      default:
        throw new Error("Unsupported revenue adjustment type");
    }
  }

  const currencies = [...buckets.values()]
    .map((bucket) => ({
      ...bucket,
      netCashCollectedMinor: bucket.grossPaidMinor - bucket.succeededRefundMinor,
    }))
    .sort((a, b) => a.currency.localeCompare(b.currency));

  return {
    quality: invoices.length === 0 && adjustments.length === 0 ? "unavailable" : "provisional",
    sourceCoverage: "not_certified",
    currencies,
    invoiceCount: invoices.filter((invoice) => invoice.includeInGross !== false).length,
    adjustmentCount: adjustments.length,
    unassignedAdjustmentCount,
  };
}

function getBucket(
  buckets: Map<string, RevenueCurrencyReconciliation>,
  currency: string,
): RevenueCurrencyReconciliation {
  let bucket = buckets.get(currency);
  if (!bucket) {
    bucket = {
      currency,
      grossPaidMinor: 0,
      succeededRefundMinor: 0,
      pendingRefundMinor: 0,
      ambiguousRefundMinor: 0,
      ambiguousRefundCount: 0,
      netCashCollectedMinor: 0,
      issuedCreditNoteMinor: 0,
      disputeAmountMinor: 0,
      disputeCount: 0,
      unassignedAdjustmentMinor: 0,
      unassignedAdjustmentCount: 0,
    };
    buckets.set(currency, bucket);
  }
  return bucket;
}
