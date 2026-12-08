import { describe, expect, it } from "vitest";
import {
  canCertifyStripeBackfillCoverage,
  resolveStripeBackfillPageProgress,
  validateStripeBackfillPageSize,
  validateStripeBackfillWindow,
} from "./stripe-backfill-core";

describe("Stripe backfill contract", () => {
  it("accepts bounded half-open time windows and rejects invalid ranges", () => {
    expect(validateStripeBackfillWindow({ startSeconds: 100, endSeconds: 200 })).toEqual({ startSeconds: 100, endSeconds: 200 });
    expect(() => validateStripeBackfillWindow({ startSeconds: 200, endSeconds: 100 })).toThrow("Invalid Stripe backfill window");
    expect(() => validateStripeBackfillWindow({ startSeconds: 0, endSeconds: 32 * 24 * 60 * 60 })).toThrow("Invalid Stripe backfill window");
  });
  it("limits page size to 1..100", () => {
    expect(validateStripeBackfillPageSize(100)).toBe(100);
    expect(() => validateStripeBackfillPageSize(101)).toThrow("Invalid Stripe backfill page size");
    expect(() => validateStripeBackfillPageSize(0)).toThrow("Invalid Stripe backfill page size");
  });
  it("persists a new cursor while more pages remain", () => {
    expect(resolveStripeBackfillPageProgress({ previousCursor: "in_old", hasMore: true, lastObjectId: "in_new" }))
      .toEqual({ cursorAfter: "in_new", paginationComplete: false });
  });
  it("rejects a non-advancing cursor", () => {
    expect(() => resolveStripeBackfillPageProgress({ previousCursor: "in_same", hasMore: true, lastObjectId: "in_same" }))
      .toThrow("Stripe backfill cursor did not advance");
  });
  it("marks pagination complete only when the source reports no further page", () => {
    expect(resolveStripeBackfillPageProgress({ previousCursor: "in_last", hasMore: false, lastObjectId: "in_last" }))
      .toEqual({ cursorAfter: null, paginationComplete: true });
  });
  it("requires a complete scan and zero discrepancies before certification", () => {
    const complete = {
      status: "completed" as const, paginationComplete: true,
      sourceSnapshotAt: new Date("2026-12-01T00:00:00.000Z"),
      comparisonCompletedAt: new Date("2026-12-01T00:05:00.000Z"),
      missingLocalRecords: 0, unmatchedLocalRecords: 0, conflicts: 0, failedPages: 0,
    };
    expect(canCertifyStripeBackfillCoverage(complete)).toBe(true);
    expect(canCertifyStripeBackfillCoverage({ ...complete, paginationComplete: false })).toBe(false);
    expect(canCertifyStripeBackfillCoverage({ ...complete, conflicts: 1 })).toBe(false);
    expect(canCertifyStripeBackfillCoverage({ ...complete, missingLocalRecords: 1 })).toBe(false);
  });
});
