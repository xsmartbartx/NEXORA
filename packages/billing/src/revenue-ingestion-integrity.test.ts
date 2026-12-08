import { describe, expect, it } from "vitest";
import { createRevenueIntegrityExceptionKey } from "./revenue-ingestion-integrity-core";

describe("Revenue ingestion integrity keys", () => {
  it("creates deterministic SHA-256 keys for the same tenant and exception identity", () => {
    const input = {
      orgId: "org_test123",
      exceptionType: "duplicate_event" as const,
      identity: "evt_123:in_123",
    };
    expect(createRevenueIntegrityExceptionKey(input)).toBe(
      createRevenueIntegrityExceptionKey(input),
    );
    expect(createRevenueIntegrityExceptionKey(input)).toMatch(/^[a-f0-9]{64}$/);
  });

  it("isolates exception keys by tenant, type and identity", () => {
    const base = {
      orgId: "org_test123",
      exceptionType: "duplicate_event" as const,
      identity: "evt_123:in_123",
    };
    expect(createRevenueIntegrityExceptionKey(base)).not.toBe(
      createRevenueIntegrityExceptionKey({ ...base, orgId: "org_other456" }),
    );
    expect(createRevenueIntegrityExceptionKey(base)).not.toBe(
      createRevenueIntegrityExceptionKey({ ...base, identity: "evt_456:in_123" }),
    );
    expect(createRevenueIntegrityExceptionKey(base)).not.toBe(
      createRevenueIntegrityExceptionKey({ ...base, exceptionType: "currency_mismatch" }),
    );
  });
});
