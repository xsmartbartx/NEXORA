/** The reports that can run on a schedule. Periods are whole UTC weeks (Monday first) and months. */
export const SCHEDULED_REPORT_TYPES = ["weekly_growth", "monthly_growth"] as const;
export type ScheduledReportType = (typeof SCHEDULED_REPORT_TYPES)[number];

export interface ReportPeriod {
  start: Date;
  /** First instant after the period; use with `<`. */
  endExclusive: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function isScheduledReportType(value: unknown): value is ScheduledReportType {
  return (SCHEDULED_REPORT_TYPES as readonly unknown[]).includes(value);
}

/** The most recent week or month that is already over at `now`. */
export function lastCompletePeriod(type: ScheduledReportType, now: Date): ReportPeriod {
  if (type === "monthly_growth") {
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    return {
      start: new Date(Date.UTC(year, month - 1, 1)),
      endExclusive: new Date(Date.UTC(year, month, 1)),
    };
  }
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const daysSinceMonday = (now.getUTCDay() + 6) % 7;
  const endExclusive = new Date(today - daysSinceMonday * DAY_MS);
  return { start: new Date(endExclusive.getTime() - 7 * DAY_MS), endExclusive };
}

/** "Weekly Growth Report · 2026-12-20" (last day) or "Monthly Growth Report · 2026-11". */
export function scheduledReportTitle(type: ScheduledReportType, period: ReportPeriod): string {
  if (type === "monthly_growth") {
    return `Monthly Growth Report · ${period.start.toISOString().slice(0, 7)}`;
  }
  const lastDay = new Date(period.endExclusive.getTime() - 1);
  return `Weekly Growth Report · ${lastDay.toISOString().slice(0, 10)}`;
}
