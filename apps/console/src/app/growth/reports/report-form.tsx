"use client";

import { useActionState } from "react";
import { createGrowthReportAction } from "./actions";
import type { ReportFormState } from "./report-window";

const initialState: ReportFormState = { error: null };

type ReportFormProps = Readonly<{ defaultStart: string; defaultEnd: string }>;

export function ReportForm({ defaultStart, defaultEnd }: ReportFormProps) {
  const [state, formAction, pending] = useActionState(createGrowthReportAction, initialState);

  const values = state.values;

  return (
    // Remount on each failed submission so the fields show what was entered.
    <form
      key={JSON.stringify(values ?? null)}
      action={formAction}
      className="mt-5 grid gap-4 md:grid-cols-2"
    >
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Report title</span>
        <input
          name="title"
          required
          maxLength={180}
          defaultValue={values?.title ?? `Weekly Growth Report · ${defaultEnd}`}
          className="rounded-lg border border-border bg-background px-3 py-2"
        />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Report type</span>
        <select
          name="reportType"
          defaultValue={values?.reportType ?? "weekly_growth"}
          className="rounded-lg border border-border bg-background px-3 py-2"
        >
          <option value="weekly_growth">Weekly growth</option>
          <option value="monthly_growth">Monthly growth</option>
          <option value="custom">Custom period</option>
        </select>
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Period start</span>
        <input
          type="date"
          name="periodStart"
          required
          defaultValue={values?.periodStart ?? defaultStart}
          className="rounded-lg border border-border bg-background px-3 py-2"
        />
      </label>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Period end</span>
        <input
          type="date"
          name="periodEnd"
          required
          defaultValue={values?.periodEnd ?? defaultEnd}
          className="rounded-lg border border-border bg-background px-3 py-2"
        />
      </label>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive md:col-span-2">
          {state.error}
        </p>
      ) : null}
      <div className="md:col-span-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Generate immutable snapshot
        </button>
      </div>
    </form>
  );
}
