export const MAX_MANUAL_RECONCILIATION_RECOVERIES = 3;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface ReconciliationRecoveryRequest {
  runId: string;
  requestId: string;
}

export function validateReconciliationRecoveryRequest(
  value: unknown,
): ReconciliationRecoveryRequest {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("invalid_reconciliation_recovery_request");
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.runId !== "string" || !UUID_PATTERN.test(candidate.runId) ||
      typeof candidate.requestId !== "string" || !UUID_PATTERN.test(candidate.requestId)) {
    throw new Error("invalid_reconciliation_recovery_request");
  }
  return {
    runId: candidate.runId.toLowerCase(),
    requestId: candidate.requestId.toLowerCase(),
  };
}

export function createReconciliationRecoveryScheduleKey(input: ReconciliationRecoveryRequest): string {
  const request = validateReconciliationRecoveryRequest(input);
  return `recovery:${request.runId}:${request.requestId}`;
}
