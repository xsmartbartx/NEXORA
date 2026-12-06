import { describe, expect, it } from "vitest";
import { validateStripeInvoiceWorkerRuntimeInput } from "./stripe-reconciliation-worker-runtime";

describe("Stripe invoice worker runtime input", () => {
  it("uses bounded defaults", () => {
    expect(validateStripeInvoiceWorkerRuntimeInput({ orgId: "org_123" })).toEqual({
      pageSize: 100,
      leaseDurationMs: 300_000,
    });
  });
  it("accepts a supported page size and lease duration", () => {
    expect(validateStripeInvoiceWorkerRuntimeInput({
      orgId: "org_123", pageSize: 25, leaseDurationMs: 60_000,
    })).toEqual({ pageSize: 25, leaseDurationMs: 60_000 });
  });
  it("rejects malformed organisation identifiers", () => {
    expect(() => validateStripeInvoiceWorkerRuntimeInput({ orgId: "tenant-123" }))
      .toThrow("invalid_worker_org");
  });
  it("rejects out-of-range page sizes", () => {
    expect(() => validateStripeInvoiceWorkerRuntimeInput({ orgId: "org_123", pageSize: 101 }))
      .toThrow("invalid_worker_page_size");
  });
  it("rejects short or excessive leases", () => {
    expect(() => validateStripeInvoiceWorkerRuntimeInput({ orgId: "org_123", leaseDurationMs: 10_000 }))
      .toThrow("invalid_worker_lease_duration");
    expect(() => validateStripeInvoiceWorkerRuntimeInput({ orgId: "org_123", leaseDurationMs: 1_000_000 }))
      .toThrow("invalid_worker_lease_duration");
  });
});
