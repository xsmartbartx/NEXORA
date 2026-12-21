import { describe, expect, it } from "vitest";
import {
  parseReportWindow,
  parseRetentionDays,
  parseUtcDate,
  ReportValidationError,
} from "./report-window";

const base = {
  title: "Weekly Growth Report",
  reportType: "custom",
  periodStart: "2026-12-01",
  periodEnd: "2026-12-07",
};

describe("parseUtcDate", () => {
  it("parses a calendar date as midnight UTC", () => {
    expect(parseUtcDate("2026-02-28", "Start date").toISOString()).toBe("2026-02-28T00:00:00.000Z");
  });

  it("trims surrounding whitespace", () => {
    expect(parseUtcDate(" 2026-12-01 ", "Start date").toISOString()).toBe(
      "2026-12-01T00:00:00.000Z",
    );
  });

  it.each(["", "2026-2-1", "2026-02-30", "2026-13-01", "01-12-2026", "2026-12-01T00:00"])(
    "rejects %j",
    (value) => {
      expect(() => parseUtcDate(value, "Start date")).toThrow("Start date must be a valid date");
    },
  );

  it("rejects non-string input such as a missing form field", () => {
    expect(() => parseUtcDate(null, "End date")).toThrow("End date must be a valid date");
  });
});

describe("parseReportWindow", () => {
  it("returns an inclusive end at the last millisecond and an exclusive end the next day", () => {
    const window = parseReportWindow(base);
    expect(window.periodStart.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(window.periodEnd.toISOString()).toBe("2026-12-07T00:00:00.000Z");
    expect(window.periodEndInclusive.toISOString()).toBe("2026-12-07T23:59:59.999Z");
    expect(window.periodEndExclusive.toISOString()).toBe("2026-12-08T00:00:00.000Z");
    expect(window.periodDays).toBe(7);
  });

  it("accepts a single-day custom report", () => {
    const window = parseReportWindow({ ...base, periodEnd: "2026-12-01" });
    expect(window.periodDays).toBe(1);
  });

  it("trims the title and rejects empty or over-long titles", () => {
    expect(parseReportWindow({ ...base, title: "  Q4  " }).title).toBe("Q4");
    expect(() => parseReportWindow({ ...base, title: "   " })).toThrow("Report title");
    expect(() => parseReportWindow({ ...base, title: null })).toThrow("Report title");
    expect(parseReportWindow({ ...base, title: "x".repeat(180) }).title).toHaveLength(180);
    expect(() => parseReportWindow({ ...base, title: "x".repeat(181) })).toThrow("Report title");
  });

  it("defaults a missing report type to custom and rejects unknown types", () => {
    expect(parseReportWindow({ ...base, reportType: null }).reportType).toBe("custom");
    expect(() => parseReportWindow({ ...base, reportType: "daily" })).toThrow(
      "Unsupported report type",
    );
  });

  it("rejects an end date before the start date", () => {
    expect(() => parseReportWindow({ ...base, periodEnd: "2026-11-30" })).toThrow(
      "End date must be on or after the start date",
    );
  });

  it("allows up to 366 days and rejects longer periods", () => {
    expect(
      parseReportWindow({ ...base, periodStart: "2024-01-01", periodEnd: "2024-12-31" }).periodDays,
    ).toBe(366);
    expect(() =>
      parseReportWindow({ ...base, periodStart: "2025-01-01", periodEnd: "2026-01-02" }),
    ).toThrow("cannot exceed 366 days");
  });

  it("requires exactly seven days for a weekly report", () => {
    expect(parseReportWindow({ ...base, reportType: "weekly_growth" }).reportType).toBe(
      "weekly_growth",
    );
    expect(() =>
      parseReportWindow({ ...base, reportType: "weekly_growth", periodEnd: "2026-12-08" }),
    ).toThrow("exactly seven calendar days");
  });

  it("requires one complete UTC month for a monthly report, leap years included", () => {
    const monthly = { ...base, reportType: "monthly_growth" };
    expect(
      parseReportWindow({ ...monthly, periodStart: "2028-02-01", periodEnd: "2028-02-29" }),
    ).toBeTruthy();
    expect(
      parseReportWindow({ ...monthly, periodStart: "2026-12-01", periodEnd: "2026-12-31" })
        .periodDays,
    ).toBe(31);
    for (const [periodStart, periodEnd] of [
      ["2026-12-02", "2026-12-31"],
      ["2026-12-01", "2026-12-30"],
      ["2026-11-01", "2026-12-31"],
    ]) {
      expect(() => parseReportWindow({ ...monthly, periodStart, periodEnd })).toThrow(
        "one complete UTC calendar month",
      );
    }
  });
});

describe("ReportValidationError", () => {
  it("marks every validation failure as a user-fixable error", () => {
    expect(() => parseReportWindow({ ...base, periodEnd: "2026-11-30" })).toThrow(
      ReportValidationError,
    );
    expect(() => parseUtcDate("nope", "Start date")).toThrow(ReportValidationError);
  });
});

describe("parseRetentionDays", () => {
  it("reads the choices Console offers; empty keeps reports for good", () => {
    expect(parseRetentionDays("")).toBeNull();
    expect(parseRetentionDays("90")).toBe(90);
  });

  // A missing field must never read as a retention: it would delete reports.
  it.each([null, undefined, "0", "1", "-90", "abc", "90.5"])("refuses %j", (value) => {
    expect(() => parseRetentionDays(value)).toThrow(ReportValidationError);
  });
});
