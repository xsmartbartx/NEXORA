import { describe, expect, it } from "vitest";
import { validateStripeAdjustmentWorkerInput } from "./stripe-revenue-adjustment-worker";

describe("Stripe adjustment worker input", () => {
  it("uses bounded defaults for trusted internal work", () => {
    expect(validateStripeAdjustmentWorkerInput({ orgId: "org_abc123" })).toEqual({
      pageSize: 100,
      leaseDurationMs: 120_000,
    });
  });

  it("accepts valid page and lease bounds", () => {
    expect(validateStripeAdjustmentWorkerInput({
      orgId: "org_abc123",
      pageSize: 25,
      leaseDurationMs: 30_000,
    })).toEqual({ pageSize: 25, leaseDurationMs: 30_000 });
    expect(validateStripeAdjustmentWorkerInput({
      orgId: "org_abc123",
      pageSize: 100,
      leaseDurationMs: 900_000,
    })).toEqual({ pageSize: 100, leaseDurationMs: 900_000 });
  });

  it("rejects malformed organisation identifiers", () => {
    expect(() => validateStripeAdjustmentWorkerInput({ orgId: "org_abc/123" }))
      .toThrow("invalid_worker_org");
    expect(() => validateStripeAdjustmentWorkerInput({ orgId: "user_abc123" }))
      .toThrow("invalid_worker_org");
  });

  it("rejects unbounded page sizes and lease durations", () => {
    expect(() => validateStripeAdjustmentWorkerInput({ orgId: "org_abc123", pageSize: 0 }))
      .toThrow();
    expect(() => validateStripeAdjustmentWorkerInput({ orgId: "org_abc123", pageSize: 101 }))
      .toThrow();
    expect(() => validateStripeAdjustmentWorkerInput({ orgId: "org_abc123", leaseDurationMs: 29_999 }))
      .toThrow("invalid_worker_lease_duration");
    expect(() => validateStripeAdjustmentWorkerInput({ orgId: "org_abc123", leaseDurationMs: 900_001 }))
      .toThrow("invalid_worker_lease_duration");
  });
});
