import { describe, expect, it } from "vitest";
import { resolveRefundLifecycleEvents } from "./growth-revenue-refund-lifecycle-core";

describe("Refund lifecycle resolution", () => {
  it("uses the latest Stripe event timestamp rather than webhook arrival order", () => {
    const result = resolveRefundLifecycleEvents([
      {
        stripeObjectId: "re_1",
        invoiceId: "in_1",
        status: "succeeded",
        amountMinor: 500,
        currency: "usd",
        occurredAt: 200,
      },
      {
        stripeObjectId: "re_1",
        invoiceId: "in_1",
        status: "pending",
        amountMinor: 500,
        currency: "usd",
        occurredAt: 100,
      },
    ]);

    expect(result).toEqual([
      {
        stripeObjectId: "re_1",
        invoiceId: "in_1",
        status: "succeeded",
        amountMinor: 500,
        currency: "usd",
        occurredAt: 200,
      },
    ]);
  });

  it("marks same-timestamp conflicting states as ambiguous", () => {
    const result = resolveRefundLifecycleEvents([
      {
        stripeObjectId: "re_1",
        invoiceId: "in_1",
        status: "pending",
        amountMinor: 500,
        currency: "usd",
        occurredAt: 200,
      },
      {
        stripeObjectId: "re_1",
        invoiceId: "in_1",
        status: "succeeded",
        amountMinor: 500,
        currency: "usd",
        occurredAt: 200,
      },
    ]);

    expect(result[0].status).toBe("ambiguous");
  });

  it("does not collapse different refund objects", () => {
    const result = resolveRefundLifecycleEvents([
      {
        stripeObjectId: "re_1",
        invoiceId: "in_1",
        status: "pending",
        amountMinor: 100,
        currency: "eur",
        occurredAt: 100,
      },
      {
        stripeObjectId: "re_2",
        invoiceId: "in_1",
        status: "succeeded",
        amountMinor: 200,
        currency: "eur",
        occurredAt: 100,
      },
    ]);

    expect(result).toHaveLength(2);
  });

  it("rejects malformed or unsafe financial facts", () => {
    expect(() =>
      resolveRefundLifecycleEvents([
        {
          stripeObjectId: "re_1",
          invoiceId: "in_1",
          status: "succeeded",
          amountMinor: Number.MAX_SAFE_INTEGER + 1,
          currency: "usd",
          occurredAt: 100,
        },
      ]),
    ).toThrow("Invalid refund lifecycle event");
  });
  it("marks same-timestamp amount conflicts as ambiguous", () => {
    const result = resolveRefundLifecycleEvents([
      {
        stripeObjectId: "re_1",
        invoiceId: "in_1",
        status: "succeeded",
        amountMinor: 500,
        currency: "usd",
        occurredAt: 200,
      },
      {
        stripeObjectId: "re_1",
        invoiceId: "in_1",
        status: "succeeded",
        amountMinor: 600,
        currency: "usd",
        occurredAt: 200,
      },
    ]);

    expect(result[0].status).toBe("ambiguous");
  });

});
