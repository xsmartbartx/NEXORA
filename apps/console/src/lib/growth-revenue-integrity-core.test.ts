import { describe, expect, it } from "vitest";
import { assessRevenueDataIntegrity } from "./growth-revenue-integrity-core";

const periodEnd = new Date("2026-12-03T12:00:00.000Z");
const now = new Date("2026-12-03T12:10:00.000Z");

describe("Revenue data integrity", () => {
  it("reports complete coverage only when both streams reach period end", () => {
    const result = assessRevenueDataIntegrity({
      periodEnd,
      now,
      watermarks: [
        { stream: "invoice_paid", status: "healthy", coveredThrough: periodEnd, lastSuccessAt: now, consecutiveFailures: 0 },
        { stream: "revenue_adjustment", status: "healthy", coveredThrough: periodEnd, lastSuccessAt: now, consecutiveFailures: 0 },
      ],
      exceptions: [],
    });
    expect(result).toMatchObject({
      coverageStatus: "complete",
      freshnessStatus: "fresh",
      operationalStatus: "healthy",
      missingStreams: [],
    });
  });

  it("does not claim coverage when a stream watermark is behind", () => {
    const result = assessRevenueDataIntegrity({
      periodEnd,
      now,
      watermarks: [
        { stream: "invoice_paid", status: "healthy", coveredThrough: periodEnd, lastSuccessAt: now, consecutiveFailures: 0 },
        { stream: "revenue_adjustment", status: "healthy", coveredThrough: new Date(periodEnd.getTime() - 1), lastSuccessAt: now, consecutiveFailures: 0 },
      ],
      exceptions: [],
    });
    expect(result.coverageStatus).toBe("incomplete");
    expect(result.missingStreams).toEqual(["revenue_adjustment"]);
    expect(result.operationalStatus).toBe("warning");
  });

  it("does not mark freshness as fresh when one required stream has no heartbeat", () => {
    const result = assessRevenueDataIntegrity({
      periodEnd,
      now,
      watermarks: [
        { stream: "invoice_paid", status: "healthy", coveredThrough: periodEnd, lastSuccessAt: now, consecutiveFailures: 0 },
        { stream: "revenue_adjustment", status: "unknown", coveredThrough: null, lastSuccessAt: null, consecutiveFailures: 1 },
      ],
      exceptions: [],
    });
    expect(result).toMatchObject({
      coverageStatus: "incomplete",
      freshnessStatus: "unknown",
      operationalStatus: "warning",
    });
  });

  it("reports unknown when no source watermarks exist", () => {
    const result = assessRevenueDataIntegrity({ periodEnd, now, watermarks: [], exceptions: [] });
    expect(result).toMatchObject({
      coverageStatus: "unknown",
      freshnessStatus: "unknown",
      operationalStatus: "unknown",
    });
  });

  it("escalates stale heartbeat and critical exceptions", () => {
    const result = assessRevenueDataIntegrity({
      periodEnd,
      now,
      watermarks: [
        { stream: "invoice_paid", status: "healthy", coveredThrough: periodEnd, lastSuccessAt: new Date(now.getTime() - 60 * 60 * 1000), consecutiveFailures: 0 },
        { stream: "revenue_adjustment", status: "healthy", coveredThrough: periodEnd, lastSuccessAt: now, consecutiveFailures: 0 },
      ],
      exceptions: [
        { exceptionType: "unmatched_adjustment", severity: "critical", status: "open", occurrences: 2, lastSeenAt: now },
      ],
    });
    expect(result).toMatchObject({
      freshnessStatus: "stale",
      operationalStatus: "critical",
      criticalExceptionCount: 1,
      exceptionCountsByType: { unmatched_adjustment: 2 },
    });
  });

  it("rejects duplicate stream watermarks and invalid assessment settings", () => {
    const watermark = { stream: "invoice_paid" as const, status: "healthy" as const, coveredThrough: periodEnd, lastSuccessAt: now, consecutiveFailures: 0 };
    expect(() => assessRevenueDataIntegrity({ periodEnd, now, watermarks: [watermark, watermark], exceptions: [] })).toThrow("Duplicate");
    expect(() => assessRevenueDataIntegrity({ periodEnd, now, staleAfterMs: 0, watermarks: [], exceptions: [] })).toThrow("Invalid");
  });
});
