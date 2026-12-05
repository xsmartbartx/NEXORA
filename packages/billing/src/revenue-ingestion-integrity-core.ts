import { createHash } from "node:crypto";

export type RevenueIntegrityExceptionType =
  | "duplicate_event"
  | "unmatched_adjustment"
  | "currency_mismatch"
  | "invalid_amount"
  | "ingestion_gap"
  | "stale_source";

export function createRevenueIntegrityExceptionKey(input: {
  orgId: string;
  exceptionType: RevenueIntegrityExceptionType;
  identity: string;
}): string {
  return createHash("sha256")
    .update(["stripe", input.orgId, input.exceptionType, input.identity].join(":"))
    .digest("hex");
}
