import { describe, expect, it } from "vitest";
import {
  planStripeReconciliationWindows,
  validateStripeReconciliationScheduleInput,
  createStripeReconciliationScheduleKey,
} from "./stripe-reconciliation-run-manager-core";

const epoch = (value: string) => Math.floor(new Date(value).getTime() / 1000);

describe("Stripe reconciliation run manager core", () => {
  it("uses bounded defaults and validates all scheduler limits", () => {
    expect(validateStripeReconciliationScheduleInput({ nowSeconds: epoch("2026-12-07T12:00:00Z") }))
      .toEqual({ lookbackMonths: 12, maxRuns: 5, organisationLimit: 100 });
    expect(() => validateStripeReconciliationScheduleInput({ nowSeconds: 1, lookbackMonths: 37 }))
      .toThrow("invalid_reconciliation_lookback_months");
    expect(() => validateStripeReconciliationScheduleInput({ nowSeconds: 1, maxRuns: 26 }))
      .toThrow("invalid_reconciliation_run_limit");
    expect(() => validateStripeReconciliationScheduleInput({ nowSeconds: 1, organisationLimit: 501 }))
      .toThrow("invalid_reconciliation_organisation_limit");
  });

  it("plans stable half-open UTC calendar months oldest-first", () => {
    const windows = planStripeReconciliationWindows({
      nowSeconds: epoch("2026-12-07T12:00:00Z"),
      lookbackMonths: 2,
    });
    expect(windows).toEqual([
      { startSeconds: epoch("2026-11-01T00:00:00Z"), endSeconds: epoch("2026-12-01T00:00:00Z") },
      { startSeconds: epoch("2026-12-01T00:00:00Z"), endSeconds: epoch("2027-01-01T00:00:00Z") },
    ]);
  });

  it("keeps every source window within Stripe's 31-day bound, including leap February", () => {
    const windows = planStripeReconciliationWindows({
      nowSeconds: epoch("2024-02-15T12:00:00Z"),
      lookbackMonths: 3,
    });
    expect(windows).toHaveLength(3);
    expect(Math.max(...windows.map((window) => window.endSeconds - window.startSeconds)))
      .toBeLessThanOrEqual(31 * 24 * 60 * 60);
    expect(windows[0]).toEqual({
      startSeconds: epoch("2023-12-01T00:00:00Z"),
      endSeconds: epoch("2024-01-01T00:00:00Z"),
    });
    expect(windows[2]).toEqual({
      startSeconds: epoch("2024-02-01T00:00:00Z"),
      endSeconds: epoch("2024-03-01T00:00:00Z"),
    });
  });

  it("creates deterministic generation-scoped idempotency keys", () => {
    expect(createStripeReconciliationScheduleKey({
      generationMonth: "2026-12",
      windowStartSeconds: epoch("2026-11-01T00:00:00Z"),
    })).toBe("monthly:2026-12:" + epoch("2026-11-01T00:00:00Z"));
    expect(() => createStripeReconciliationScheduleKey({
      generationMonth: "2026-13",
      windowStartSeconds: 1,
    })).toThrow("invalid_reconciliation_schedule_key");
  });

  it("rejects invalid scheduler timestamps", () => {
    expect(() => planStripeReconciliationWindows({ nowSeconds: Number.NaN, lookbackMonths: 1 }))
      .toThrow("invalid_reconciliation_schedule_time");
  });
});
