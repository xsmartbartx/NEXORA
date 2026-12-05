import { and, eq, gte, inArray, lt } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import {
  db,
  growthRevenueAdjustments,
  growthRevenueEvents,
  growthRevenueRefundStatusEvents,
} from "@nexora/database";
import { reconcileGrowthRevenue } from "./growth-revenue-reconciliation-core";
import { resolveRefundLifecycleEvents } from "./growth-revenue-refund-lifecycle-core";

export type GrowthRevenueReconciliationPeriod = {
  start: Date;
  end: Date;
};

function assertPeriod(period: GrowthRevenueReconciliationPeriod): void {
  if (
    !(period.start instanceof Date) ||
    !(period.end instanceof Date) ||
    !Number.isFinite(period.start.getTime()) ||
    !Number.isFinite(period.end.getTime()) ||
    period.end <= period.start
  ) {
    throw new Error("A valid half-open UTC period [start, end) is required");
  }
}

/**
 * Read-only organisation-scoped reconciliation. Tenant identity is resolved
 * from the authenticated session; the caller cannot select another org.
 *
 * The result remains provisional because this ledger currently has no certified
 * Stripe ingestion watermark or completeness manifest.
 */
export async function getGrowthRevenueReconciliation(
  period: GrowthRevenueReconciliationPeriod,
) {
  assertPeriod(period);
  const { orgId } = await requireOrg();

  const invoices = await db
    .select({
      invoiceId: growthRevenueEvents.stripeInvoiceId,
      amountPaidMinor: growthRevenueEvents.amountPaidMinor,
      currency: growthRevenueEvents.currency,
    })
    .from(growthRevenueEvents)
    .where(
      and(
        eq(growthRevenueEvents.orgId, orgId),
        gte(growthRevenueEvents.paidAt, period.start),
        lt(growthRevenueEvents.paidAt, period.end),
      ),
    );

  const adjustments = await db
    .select({
      invoiceId: growthRevenueAdjustments.stripeInvoiceId,
      stripeObjectId: growthRevenueAdjustments.stripeObjectId,
      adjustmentType: growthRevenueAdjustments.adjustmentType,
      status: growthRevenueAdjustments.status,
      amountMinor: growthRevenueAdjustments.amountMinor,
      currency: growthRevenueAdjustments.currency,
    })
    .from(growthRevenueAdjustments)
    .where(
      and(
        eq(growthRevenueAdjustments.orgId, orgId),
        gte(growthRevenueAdjustments.occurredAt, period.start),
        lt(growthRevenueAdjustments.occurredAt, period.end),
      ),
    );

  const refundStatusEvents = await db
    .select({
      stripeObjectId: growthRevenueRefundStatusEvents.stripeObjectId,
      invoiceId: growthRevenueRefundStatusEvents.stripeInvoiceId,
      status: growthRevenueRefundStatusEvents.status,
      amountMinor: growthRevenueRefundStatusEvents.amountMinor,
      currency: growthRevenueRefundStatusEvents.currency,
      occurredAt: growthRevenueRefundStatusEvents.occurredAt,
    })
    .from(growthRevenueRefundStatusEvents)
    .where(
      and(
        eq(growthRevenueRefundStatusEvents.orgId, orgId),
        gte(growthRevenueRefundStatusEvents.occurredAt, period.start),
        lt(growthRevenueRefundStatusEvents.occurredAt, period.end),
      ),
    );

  const resolvedRefunds = resolveRefundLifecycleEvents(
    refundStatusEvents.map((event) => ({
      stripeObjectId: event.stripeObjectId,
      invoiceId: event.invoiceId,
      status: event.status as "pending" | "succeeded",
      amountMinor: event.amountMinor,
      currency: event.currency,
      occurredAt: event.occurredAt.getTime(),
    })),
  ).map((event) => ({
    invoiceId: event.invoiceId,
    adjustmentType: "refund",
    status: event.status,
    amountMinor: event.amountMinor,
    currency: event.currency,
  }));

  const lifecycleRefundIds = new Set(refundStatusEvents.map((event) => event.stripeObjectId));
  const legacyRefunds = adjustments
    .filter(
      (adjustment) =>
        adjustment.adjustmentType === "refund" &&
        !lifecycleRefundIds.has(adjustment.stripeObjectId),
    )
    .map(({ invoiceId, adjustmentType, status, amountMinor, currency }) => ({
      invoiceId,
      adjustmentType,
      status,
      amountMinor,
      currency,
    }));
  const nonRefundAdjustments = adjustments
    .filter((adjustment) => adjustment.adjustmentType !== "refund")
    .map(({ invoiceId, adjustmentType, status, amountMinor, currency }) => ({
      invoiceId,
      adjustmentType,
      status,
      amountMinor,
      currency,
    }));

  // A refund may refer to an invoice paid in an earlier period. Resolve those
  // invoice IDs against the same organisation's immutable invoice ledger.
  const selectedInvoiceIds = new Set(invoices.map((invoice) => invoice.invoiceId));
  const adjustmentInvoiceIds = [
    ...new Set([
      ...adjustments.map((item) => item.invoiceId),
      ...resolvedRefunds.map((item) => item.invoiceId),
    ]),
  ];
  const missingInvoiceIds = adjustmentInvoiceIds.filter((id) => !selectedInvoiceIds.has(id));

  const priorInvoiceRows = missingInvoiceIds.length
    ? await db
        .select({
          invoiceId: growthRevenueEvents.stripeInvoiceId,
          amountPaidMinor: growthRevenueEvents.amountPaidMinor,
          currency: growthRevenueEvents.currency,
        })
        .from(growthRevenueEvents)
        .where(
          and(
            eq(growthRevenueEvents.orgId, orgId),
            inArray(growthRevenueEvents.stripeInvoiceId, missingInvoiceIds),
          ),
        )
    : [];
  const priorOrOutOfPeriodInvoices = priorInvoiceRows.map((invoice) => ({
    ...invoice,
    includeInGross: false as const,
  }));

  return {
    period: {
      start: period.start.toISOString(),
      end: period.end.toISOString(),
      timezone: "UTC",
      interval: "[start, end)",
    },
    generatedAt: new Date().toISOString(),
    ...reconcileGrowthRevenue(
      [...invoices, ...priorOrOutOfPeriodInvoices],
      [...nonRefundAdjustments, ...legacyRefunds, ...resolvedRefunds],
    ),
  };
}
