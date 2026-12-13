import { describe, expect, it } from "vitest";
import { zeroFillDailySeries } from "./series";

describe("zeroFillDailySeries", () => {
  const end = new Date("2026-12-13T23:30:00Z");

  it("returns exactly `days` UTC days, oldest first, ending on the end date", () => {
    const series = zeroFillDailySeries([], 3, end);
    expect(series).toEqual([
      { day: "2026-12-11", count: 0 },
      { day: "2026-12-12", count: 0 },
      { day: "2026-12-13", count: 0 },
    ]);
  });

  it("keeps the counts of days that had events and zero-fills the rest", () => {
    const series = zeroFillDailySeries(
      [
        { day: "2026-12-12", count: 4 },
        { day: "2026-12-13", count: 1 },
      ],
      3,
      end,
    );
    expect(series.map((p) => p.count)).toEqual([0, 4, 1]);
  });

  it("ignores rows outside the window", () => {
    const series = zeroFillDailySeries([{ day: "2026-11-01", count: 9 }], 2, end);
    expect(series.every((p) => p.count === 0)).toBe(true);
  });

  it("crosses month and year boundaries", () => {
    const series = zeroFillDailySeries([], 3, new Date("2027-01-01T00:10:00Z"));
    expect(series.map((p) => p.day)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
  });

  it("returns an empty series for zero days", () => {
    expect(zeroFillDailySeries([{ day: "2026-12-13", count: 1 }], 0, end)).toEqual([]);
  });
});
