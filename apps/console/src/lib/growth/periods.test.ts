import { describe, expect, it } from "vitest";
import { isScheduledReportType, lastCompletePeriod, scheduledReportTitle } from "./periods";

const iso = (type: "weekly_growth" | "monthly_growth", now: string) => {
  const { start, endExclusive } = lastCompletePeriod(type, new Date(now));
  return [start.toISOString().slice(0, 10), endExclusive.toISOString().slice(0, 10)];
};

describe("lastCompletePeriod", () => {
  it.each([
    ["Monday, first instant", "2026-12-21T00:00:00Z"],
    ["midweek", "2026-12-24T13:00:00Z"],
    ["Sunday, last instant", "2026-12-27T23:59:59.999Z"],
  ])("weekly on %s is the Monday-to-Sunday week before", (_label, now) => {
    expect(iso("weekly_growth", now)).toEqual(["2026-12-14", "2026-12-21"]);
  });

  it("monthly is the previous calendar month, also across a year and in a leap year", () => {
    expect(iso("monthly_growth", "2027-01-01T00:00:00Z")).toEqual(["2026-12-01", "2027-01-01"]);
    expect(iso("monthly_growth", "2028-03-31T10:00:00Z")).toEqual(["2028-02-01", "2028-03-01"]);
  });
});

describe("scheduledReportTitle", () => {
  it("names a week by its last day and a month by its number", () => {
    const now = new Date("2026-12-24T00:00:00Z");
    expect(scheduledReportTitle("weekly_growth", lastCompletePeriod("weekly_growth", now))).toBe(
      "Weekly Growth Report · 2026-12-20",
    );
    expect(scheduledReportTitle("monthly_growth", lastCompletePeriod("monthly_growth", now))).toBe(
      "Monthly Growth Report · 2026-11",
    );
  });
});

describe("isScheduledReportType", () => {
  it("refuses the custom type and anything else", () => {
    expect(isScheduledReportType("weekly_growth")).toBe(true);
    expect(isScheduledReportType("custom")).toBe(false);
    expect(isScheduledReportType(null)).toBe(false);
  });
});
