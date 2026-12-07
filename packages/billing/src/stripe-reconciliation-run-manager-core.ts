import type { StripeBackfillWindow } from "./stripe-backfill-core";

export const STRIPE_RECONCILIATION_MAX_WINDOW_SECONDS = 31 * 24 * 60 * 60;
export const STRIPE_RECONCILIATION_MAX_LOOKBACK_MONTHS = 36;

export interface StripeReconciliationScheduleInput {
  nowSeconds: number;
  lookbackMonths?: number;
  maxRuns?: number;
  organisationLimit?: number;
}

export interface StripeReconciliationScheduleLimits {
  lookbackMonths: number;
  maxRuns: number;
  organisationLimit: number;
}

export function validateStripeReconciliationScheduleInput(
  input: StripeReconciliationScheduleInput,
): StripeReconciliationScheduleLimits {
  if (!Number.isSafeInteger(input.nowSeconds) || input.nowSeconds <= 0) {
    throw new Error("invalid_reconciliation_schedule_time");
  }
  const lookbackMonths = input.lookbackMonths ?? 12;
  const maxRuns = input.maxRuns ?? 5;
  const organisationLimit = input.organisationLimit ?? 100;
  if (!Number.isSafeInteger(lookbackMonths) || lookbackMonths < 1 ||
      lookbackMonths > STRIPE_RECONCILIATION_MAX_LOOKBACK_MONTHS) {
    throw new Error("invalid_reconciliation_lookback_months");
  }
  if (!Number.isSafeInteger(maxRuns) || maxRuns < 1 || maxRuns > 25) {
    throw new Error("invalid_reconciliation_run_limit");
  }
  if (!Number.isSafeInteger(organisationLimit) || organisationLimit < 1 || organisationLimit > 500) {
    throw new Error("invalid_reconciliation_organisation_limit");
  }
  return { lookbackMonths, maxRuns, organisationLimit };
}

/** Deterministic UTC calendar-month windows using half-open [start,end) bounds. */
export function planStripeReconciliationWindows(input: {
  nowSeconds: number;
  lookbackMonths: number;
}): StripeBackfillWindow[] {
  const limits = validateStripeReconciliationScheduleInput({
    nowSeconds: input.nowSeconds,
    lookbackMonths: input.lookbackMonths,
    maxRuns: 1,
    organisationLimit: 1,
  });
  const now = new Date(input.nowSeconds * 1000);
  const currentMonthStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);
  const firstMonth = new Date(currentMonthStart);
  firstMonth.setUTCMonth(firstMonth.getUTCMonth() - (limits.lookbackMonths - 1));
  const windows: StripeBackfillWindow[] = [];
  for (let index = 0; index < limits.lookbackMonths; index += 1) {
    const start = new Date(firstMonth);
    start.setUTCMonth(firstMonth.getUTCMonth() + index);
    const end = new Date(firstMonth);
    end.setUTCMonth(firstMonth.getUTCMonth() + index + 1);
    const startSeconds = Math.floor(start.getTime() / 1000);
    const endSeconds = Math.floor(end.getTime() / 1000);
    if (endSeconds - startSeconds > STRIPE_RECONCILIATION_MAX_WINDOW_SECONDS) {
      throw new Error("reconciliation_calendar_window_exceeds_source_limit");
    }
    windows.push({ startSeconds, endSeconds });
  }
  return windows;
}

/** Stable per-month scan generation; permits a completed historical window to be rechecked next month. */
export function createStripeReconciliationScheduleKey(input: {
  generationMonth: string;
  windowStartSeconds: number;
}): string {
  if (!/^\\d{4}-(0[1-9]|1[0-2])$/.test(input.generationMonth) ||
      !Number.isSafeInteger(input.windowStartSeconds) || input.windowStartSeconds <= 0) {
    throw new Error("invalid_reconciliation_schedule_key");
  }
  return `monthly:${input.generationMonth}:${input.windowStartSeconds}`;
}
