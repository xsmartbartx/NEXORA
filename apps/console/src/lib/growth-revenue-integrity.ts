import { sql } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import { db } from "@nexora/database";
import {
  assessRevenueDataIntegrity,
  type RevenueExceptionInput,
  type RevenueWatermarkInput,
} from "./growth-revenue-integrity-core";

type WatermarkRow = {
  stream: "invoice_paid" | "revenue_adjustment";
  status: "healthy" | "delayed" | "degraded" | "unknown";
  covered_through: Date | string | null;
  last_success_at: Date | string | null;
  consecutive_failures: number;
};

type ExceptionSummaryRow = {
  open_exception_count: string | number;
  critical_exception_count: string | number;
  oldest_open_exception_at: Date | string | null;
  exception_counts_by_type: Record<string, number> | null;
};

type ExceptionRow = {
  exception_type: string;
  severity: "info" | "warning" | "critical";
  status: "open" | "acknowledged" | "resolved";
  occurrences: number;
  last_seen_at: Date | string;
};

function asDate(value: Date | string | null): Date | null {
  if (value === null) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

/** Read-only integrity report scoped to the authenticated organisation. */
export async function getGrowthRevenueIntegrity(periodEnd: Date) {
  if (!(periodEnd instanceof Date) || !Number.isFinite(periodEnd.getTime())) {
    throw new Error("A valid reporting period end is required");
  }
  const { orgId } = await requireOrg();

  const [watermarkRows, exceptionRows, summaryRows] = await Promise.all([
    db.execute<WatermarkRow>(sql`
      select stream, status, covered_through, last_success_at, consecutive_failures
      from growth_revenue_ingestion_watermarks
      where org_id = ${orgId} and source = 'stripe'
    `),
    db.execute<ExceptionRow>(sql`
      select exception_type, severity, status, occurrences, last_seen_at
      from growth_revenue_integrity_exceptions
      where org_id = ${orgId}
      order by last_seen_at desc
      limit 500
    `),
  ]);

  const watermarks: RevenueWatermarkInput[] = watermarkRows.map((row) => ({
    stream: row.stream,
    status: row.status,
    coveredThrough: asDate(row.covered_through),
    lastSuccessAt: asDate(row.last_success_at),
    consecutiveFailures: Number(row.consecutive_failures),
  }));
  const exceptions: RevenueExceptionInput[] = exceptionRows.map((row) => ({
    exceptionType: row.exception_type,
    severity: row.severity,
    status: row.status,
    occurrences: Number(row.occurrences),
    lastSeenAt: asDate(row.last_seen_at) ?? new Date(0),
  }));

  return {
    organisationScoped: true,
    source: "stripe",
    periodEnd: periodEnd.toISOString(),
    assessment: assessRevenueDataIntegrity({ periodEnd, watermarks, exceptions }),
    exceptionSampleLimit: 500,
  };
}
