export type RefundLifecycleStatus = "pending" | "succeeded";
export type RefundLifecycleEventInput = {
  stripeObjectId: string;
  invoiceId: string;
  status: RefundLifecycleStatus;
  amountMinor: number;
  currency: string;
  occurredAt: number;
};

export type RefundLifecycleResolution = {
  stripeObjectId: string;
  invoiceId: string;
  status: RefundLifecycleStatus | "ambiguous";
  amountMinor: number;
  currency: string;
  occurredAt: number;
};

/**
 * Resolve the latest Stripe-observed refund status per refund object.
 * Different statuses or financial facts at the same event timestamp are
 * ambiguous; arrival order is deliberately not used to invent chronology.
 */
export function resolveRefundLifecycleEvents(
  events: RefundLifecycleEventInput[],
): RefundLifecycleResolution[] {
  const grouped = new Map<string, RefundLifecycleEventInput[]>();

  for (const event of events) {
    if (
      !event.stripeObjectId ||
      !event.invoiceId ||
      !Number.isSafeInteger(event.amountMinor) ||
      event.amountMinor < 0 ||
      !/^[a-z]{3}$/.test(event.currency) ||
      !Number.isFinite(event.occurredAt)
    ) {
      throw new Error("Invalid refund lifecycle event");
    }
    const group = grouped.get(event.stripeObjectId) ?? [];
    group.push(event);
    grouped.set(event.stripeObjectId, group);
  }

  return [...grouped.entries()]
    .map(([stripeObjectId, group]) => {
      const latestAt = Math.max(...group.map((event) => event.occurredAt));
      const latest = group.filter((event) => event.occurredAt === latestAt);
      const first = latest[0];
      const conflict = latest.some(
        (event) =>
          event.status !== first.status ||
          event.invoiceId !== first.invoiceId ||
          event.amountMinor !== first.amountMinor ||
          event.currency !== first.currency,
      );

      return {
        stripeObjectId,
        invoiceId: first.invoiceId,
        status: conflict ? "ambiguous" as const : first.status,
        amountMinor: first.amountMinor,
        currency: first.currency,
        occurredAt: latestAt,
      };
    })
    .sort((a, b) => a.stripeObjectId.localeCompare(b.stripeObjectId));
}
