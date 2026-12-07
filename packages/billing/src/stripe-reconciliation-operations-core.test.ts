import { describe, expect, it } from "vitest";
import {
  createReconciliationRecoveryScheduleKey,
  MAX_MANUAL_RECONCILIATION_RECOVERIES,
  validateReconciliationRecoveryRequest,
} from "./stripe-reconciliation-operations-core";

const runId = "2b8a7f11-2d3f-4d7a-8f31-1ab98e0f6c22";
const requestId = "d17b6e0d-9f4e-4e31-8e54-6a5a9a0f11b2";

describe("reconciliation recovery contract", () => {
  it("accepts only canonical UUID run and idempotency identifiers", () => {
    expect(validateReconciliationRecoveryRequest({ runId, requestId }))
      .toEqual({ runId, requestId });
    expect(() => validateReconciliationRecoveryRequest(null))
      .toThrow("invalid_reconciliation_recovery_request");
    expect(() => validateReconciliationRecoveryRequest({ runId: "org_123", requestId }))
      .toThrow("invalid_reconciliation_recovery_request");
    expect(() => validateReconciliationRecoveryRequest({ runId, requestId: "not-a-uuid" }))
      .toThrow("invalid_reconciliation_recovery_request");
  });

  it("creates a deterministic idempotency key within the database constraint", () => {
    const key = createReconciliationRecoveryScheduleKey({ runId, requestId });
    expect(key).toBe(`recovery:${runId}:${requestId}`);
    expect(key).toMatch(/^[a-z0-9:_-]{1,120}$/);
  });

  it("bounds manual recovery attempts", () => {
    expect(MAX_MANUAL_RECONCILIATION_RECOVERIES).toBe(3);
  });
});
