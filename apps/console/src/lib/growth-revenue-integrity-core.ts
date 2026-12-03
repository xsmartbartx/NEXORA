export type RevenueIntegrityStream = "invoice_paid" | "revenue_adjustment";
export type RevenueWatermarkStatus = "healthy" | "delayed" | "degraded" | "unknown";
export type RevenueExceptionSeverity = "info" | "warning" | "critical";

export type RevenueWatermarkInput = {
  stream: RevenueIntegrityStream;
  status: RevenueWatermarkStatus;
  coveredThrough: Date | null;
  lastSuccessAt: Date | null;
  consecutiveFailures: number;
};

export type RevenueExceptionInput = {
  exceptionType: string;
  severity: RevenueExceptionSeverity;
  status: "open" | "acknowledged" | "resolved";
  occurrences: number;
  lastSeenAt: Date;
};

export type RevenueIntegrityAssessment = {
  coverageStatus: "complete" | "incomplete" | "unknown";
  freshnessStatus: "fresh" | "stale" | "unknown";
  operationalStatus: "healthy" | "warning" | "critical" | "unknown";
  requiredStreams: RevenueIntegrityStream[];
  coveredStreams: RevenueIntegrityStream[];
  missingStreams: RevenueIntegrityStream[];
  openExceptionCount: number;
  criticalExceptionCount: number;
  exceptionCountsByType: Record<string, number>;
  oldestOpenExceptionAt: string | null;
  assessedAt: string;
};

/**
 * Evaluates source coverage and operational freshness without claiming the
 * underlying ledger is accounting-certified. A stream is covered only when its
 * watermark reaches the reporting period end and its ingestion status is healthy.
 */
export function assessRevenueDataIntegrity(input: {
  periodEnd: Date;
  watermarks: RevenueWatermarkInput[];
  exceptions: RevenueExceptionInput[];
  now?: Date;
  staleAfterMs?: number;
}): RevenueIntegrityAssessment {
  const now = input.now ?? new Date();
  const staleAfterMs = input.staleAfterMs ?? 30 * 60 * 1000;
  if (
    !Number.isFinite(input.periodEnd.getTime()) ||
    !Number.isFinite(now.getTime()) ||
    !Number.isSafeInteger(staleAfterMs) ||
    staleAfterMs < 1
  ) {
    throw new Error("Invalid revenue integrity assessment parameters");
  }

  const requiredStreams: RevenueIntegrityStream[] = ["invoice_paid", "revenue_adjustment"];
  const byStream = new Map<RevenueIntegrityStream, RevenueWatermarkInput>();
  for (const watermark of input.watermarks) {
    if (byStream.has(watermark.stream)) {
      throw new Error("Duplicate revenue ingestion watermark");
    }
    byStream.set(watermark.stream, watermark);
  }

  const coveredStreams = requiredStreams.filter((stream) => {
    const watermark = byStream.get(stream);
    return Boolean(
      watermark &&
      watermark.status === "healthy" &&
      watermark.coveredThrough &&
      Number.isFinite(watermark.coveredThrough.getTime()) &&
      watermark.coveredThrough >= input.periodEnd,
    );
  });
  const missingStreams = requiredStreams.filter((stream) => !coveredStreams.includes(stream));
  const coverageStatus =
    input.watermarks.length === 0
      ? "unknown"
      : missingStreams.length === 0
        ? "complete"
        : "incomplete";

  const validHeartbeats = requiredStreams
    .map((stream) => byStream.get(stream)?.lastSuccessAt)
    .filter((date): date is Date => date instanceof Date && Number.isFinite(date.getTime()));
  const freshnessStatus =
    validHeartbeats.length !== requiredStreams.length
      ? "unknown"
      : validHeartbeats.some((date) => now.getTime() - date.getTime() > staleAfterMs)
        ? "stale"
        : "fresh";

  const openExceptions = input.exceptions.filter((exception) => exception.status !== "resolved");
  const criticalExceptionCount = openExceptions.filter((exception) => exception.severity === "critical").length;
  const exceptionCountsByType: Record<string, number> = {};
  for (const exception of openExceptions) {
    exceptionCountsByType[exception.exceptionType] =
      (exceptionCountsByType[exception.exceptionType] ?? 0) + exception.occurrences;
  }

  const operationalStatus =
    criticalExceptionCount > 0
      ? "critical"
      : coverageStatus === "incomplete" || freshnessStatus === "stale" || openExceptions.length > 0
        ? "warning"
        : coverageStatus === "unknown" || freshnessStatus === "unknown"
          ? "unknown"
          : "healthy";

  const oldestOpenExceptionAt = openExceptions.length
    ? new Date(Math.min(...openExceptions.map((item) => item.lastSeenAt.getTime()))).toISOString()
    : null;

  return {
    coverageStatus,
    freshnessStatus,
    operationalStatus,
    requiredStreams,
    coveredStreams,
    missingStreams,
    openExceptionCount: openExceptions.length,
    criticalExceptionCount,
    exceptionCountsByType,
    oldestOpenExceptionAt,
    assessedAt: now.toISOString(),
  };
}
