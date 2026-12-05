import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@nexora/database";

export type RevenueIntegrityStream = "invoice_paid" | "revenue_adjustment";
export type RevenueIntegrityExceptionType =
  | "duplicate_event"
  | "unmatched_adjustment"
  | "currency_mismatch"
  | "invalid_amount"
  | "ingestion_gap"
  | "stale_source";

export type RevenueIntegritySeverity = "info" | "warning" | "critical";

export function createRevenueIntegrityExceptionKey(input: {
  orgId: string;
  exceptionType: RevenueIntegrityExceptionType;
  identity: string;
}): string {
  return createHash("sha256")
    .update(["stripe", input.orgId, input.exceptionType, input.identity].join(":"))
    .digest("hex");
}

/** A webhook heartbeat is not a completeness watermark; covered_through is deliberately untouched. */
export async function recordRevenueIngestionSuccess(
  orgId: string,
  stream: RevenueIntegrityStream,
): Promise<void> {
  await db.execute(sql`
    insert into growth_revenue_ingestion_watermarks
      (org_id, source, stream, status, last_success_at, consecutive_failures, last_error_code, updated_at)
    values
      (${orgId}, 'stripe', ${stream}, 'healthy', now(), 0, null, now())
    on conflict (org_id, source, stream) do update set
      status = 'healthy',
      last_success_at = now(),
      consecutive_failures = 0,
      last_error_code = null,
      updated_at = now()
  `);
}

/** Records a processing failure only after tenant ownership has been verified. */
export async function recordRevenueIngestionFailure(
  orgId: string,
  stream: RevenueIntegrityStream,
  errorCode: string,
): Promise<void> {
  const safeErrorCode = /^[a-z0-9_:-]{1,80}$/.test(errorCode) ? errorCode : "webhook_processing_failed";
  await db.execute(sql`
    insert into growth_revenue_ingestion_watermarks
      (org_id, source, stream, status, last_failure_at, consecutive_failures, last_error_code, updated_at)
    values
      (${orgId}, 'stripe', ${stream}, 'degraded', now(), 1, ${safeErrorCode}, now())
    on conflict (org_id, source, stream) do update set
      status = 'degraded',
      last_failure_at = now(),
      consecutive_failures = growth_revenue_ingestion_watermarks.consecutive_failures + 1,
      last_error_code = excluded.last_error_code,
      updated_at = now()
  `);
}

/** Stores only an opaque hash, Stripe object reference and constrained detail code; never raw payload or PII. */
export async function recordRevenueIntegrityException(input: {
  orgId: string;
  exceptionType: RevenueIntegrityExceptionType;
  severity: RevenueIntegritySeverity;
  identity: string;
  referenceId?: string | null;
  detailCode: string;
}): Promise<void> {
  if (!/^[a-z0-9_:-]{1,80}$/.test(input.detailCode)) {
    throw new Error("Invalid revenue integrity detail code");
  }
  const exceptionKey = createRevenueIntegrityExceptionKey(input);
  await db.execute(sql`
    insert into growth_revenue_integrity_exceptions
      (org_id, source, exception_key, exception_type, severity, status, reference_id, detail_code, occurrences, first_seen_at, last_seen_at, updated_at)
    values
      (${input.orgId}, 'stripe', ${exceptionKey}, ${input.exceptionType}, ${input.severity},
       'open', ${input.referenceId ?? null}, ${input.detailCode}, 1, now(), now(), now())
    on conflict (org_id, exception_key) do update set
      occurrences = growth_revenue_integrity_exceptions.occurrences + 1,
      last_seen_at = greatest(growth_revenue_integrity_exceptions.last_seen_at, now()),
      updated_at = now()
    where growth_revenue_integrity_exceptions.status <> 'resolved'
  `);
}
