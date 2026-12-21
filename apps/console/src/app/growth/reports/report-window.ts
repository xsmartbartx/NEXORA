/**
 * Pure validation for Growth report windows. Kept out of the "use server"
 * actions module so it can be unit-tested without a database or session.
 */

export const REPORT_TYPES = ["weekly_growth", "monthly_growth", "custom"] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

/** An input problem the user can fix; shown beside the report form. */
export class ReportValidationError extends Error {
  override name = "ReportValidationError";
}

export type ReportFormValues = {
  title: string;
  reportType: string;
  periodStart: string;
  periodEnd: string;
};

/** Result of a form submission; failed submissions echo the entered values back. */
export type ReportFormState = { error: string | null; values?: ReportFormValues };

export const MAX_TITLE_LENGTH = 180;
export const MAX_PERIOD_DAYS = 366;
const DAY_MS = 24 * 60 * 60 * 1000;

export type ReportWindowInput = {
  title: unknown;
  reportType: unknown;
  periodStart: unknown;
  periodEnd: unknown;
};

export type ReportWindow = {
  title: string;
  reportType: ReportType;
  /** First instant of the start day (UTC). */
  periodStart: Date;
  /** First instant of the end day (UTC), as entered. */
  periodEnd: Date;
  /** First instant after the end day; use with `<` in queries. */
  periodEndExclusive: Date;
  /** Last millisecond of the end day; what the snapshot stores. */
  periodEndInclusive: Date;
  periodDays: number;
};

/** Parses a `YYYY-MM-DD` calendar date as midnight UTC, rejecting impossible dates. */
export function parseUtcDate(value: unknown, label: string): Date {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new ReportValidationError(`${label} must be a valid date`);
  }
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) {
    throw new ReportValidationError(`${label} must be a valid date`);
  }
  return date;
}

function isReportType(value: string): value is ReportType {
  return (REPORT_TYPES as readonly string[]).includes(value);
}

function isWholeUtcMonth(start: Date, end: Date): boolean {
  const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0));
  return (
    start.getUTCDate() === 1 &&
    start.getUTCMonth() === end.getUTCMonth() &&
    start.getUTCFullYear() === end.getUTCFullYear() &&
    end.getUTCDate() === lastDay.getUTCDate()
  );
}

/** Validates the report form and returns the normalised UTC window. */
export function parseReportWindow(input: ReportWindowInput): ReportWindow {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (!title || title.length > MAX_TITLE_LENGTH) {
    throw new ReportValidationError(`Report title must contain 1–${MAX_TITLE_LENGTH} characters`);
  }

  const reportType = typeof input.reportType === "string" ? input.reportType : "custom";
  if (!isReportType(reportType)) throw new ReportValidationError("Unsupported report type");

  const periodStart = parseUtcDate(input.periodStart, "Start date");
  const periodEnd = parseUtcDate(input.periodEnd, "End date");
  if (periodEnd < periodStart)
    throw new ReportValidationError("End date must be on or after the start date");

  const periodEndExclusive = new Date(periodEnd.getTime() + DAY_MS);
  const periodDays = (periodEndExclusive.getTime() - periodStart.getTime()) / DAY_MS;
  if (periodDays > MAX_PERIOD_DAYS) {
    throw new ReportValidationError(`Report period cannot exceed ${MAX_PERIOD_DAYS} days`);
  }
  if (reportType === "weekly_growth" && periodDays !== 7) {
    throw new ReportValidationError("A weekly report must cover exactly seven calendar days");
  }
  if (reportType === "monthly_growth" && !isWholeUtcMonth(periodStart, periodEnd)) {
    throw new ReportValidationError("A monthly report must cover one complete UTC calendar month");
  }

  return {
    title,
    reportType,
    periodStart,
    periodEnd,
    periodEndExclusive,
    periodEndInclusive: new Date(periodEndExclusive.getTime() - 1),
    periodDays,
  };
}

/** Report retention offered in Console, in days; null keeps reports for good. */
export const RETENTION_CHOICES = [null, 90, 180, 365, 730] as const;

/** Reads the retention field ("" keeps everything), refusing a value Console does not offer. */
export function parseRetentionDays(value: unknown): number | null {
  const days = value === "" ? null : Number(value);
  const choice = RETENTION_CHOICES.find((offered) => offered === days);
  if (value === null || choice === undefined) {
    throw new ReportValidationError("Unsupported report retention");
  }
  return choice;
}
