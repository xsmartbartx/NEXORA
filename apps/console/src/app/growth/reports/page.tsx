import type { Metadata } from "next";
import { requireOrg } from "@nexora/auth/server";
import { Page, PageHeader } from "@nexora/ui";
import { listGrowthReportSnapshots } from "./actions";
import { ReportAutomation } from "./report-automation";
import { ReportForm } from "./report-form";

export const metadata: Metadata = {
  title: "Growth reports",
};

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(value),
  );
}

export default async function GrowthReportsPage() {
  await requireOrg();
  const reports = await listGrowthReportSnapshots();
  const now = new Date();
  const defaultEnd = now.toISOString().slice(0, 10);
  const defaultStart = new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  return (
    <Page>
      <PageHeader
        title="Reports"
        description="Totals for a period, saved so they do not change later."
      />

      <section className="mt-8 rounded-xl border border-border bg-card p-6">
        <h2 className="font-semibold">New report</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Counts what was created or sent for approval between the two dates (UTC).
        </p>
        <ReportForm defaultStart={defaultStart} defaultEnd={defaultEnd} />
      </section>

      <ReportAutomation />

      <section className="mt-8">
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-semibold">Saved reports</h2>
          <span className="text-xs text-muted-foreground">{reports.length} latest snapshots</span>
        </div>
        {reports.length === 0 ? (
          <div className="mt-4 rounded-xl border border-dashed border-border p-8 text-sm text-muted-foreground">
            No reports yet. Generate the first snapshot to establish a reproducible reporting
            baseline.
          </div>
        ) : (
          <div className="mt-4 grid gap-3">
            {reports.map((report) => {
              const snapshot = report.snapshot as {
                metrics?: {
                  campaigns?: { total?: number };
                  content?: { total?: number };
                  approvals?: { total?: number };
                  leads?: { total?: number };
                  experiments?: { total?: number };
                  aiDraftGenerationEventsRecorded?: number;
                  /** Legacy snapshots used this key before the metric was renamed. */
                  aiDraftsGenerated?: number;
                };
              };
              const metrics = snapshot.metrics ?? {};
              return (
                <article key={report.id} className="rounded-xl border border-border bg-card p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">{report.title}</h3>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {report.reportType.replaceAll("_", " ")} · {formatDate(report.periodStart)}{" "}
                        – {formatDate(report.periodEnd)}
                      </p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Created {formatDate(report.createdAt)} · schema v{report.schemaVersion}
                      </p>
                    </div>
                    <div className="flex gap-3 text-sm">
                      <a
                        className="font-medium text-link hover:underline"
                        href={`/growth/reports/${report.id}/export?format=json`}
                      >
                        JSON export
                      </a>
                      <a
                        className="font-medium text-link hover:underline"
                        href={`/growth/reports/${report.id}/export?format=csv`}
                      >
                        CSV export
                      </a>
                    </div>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                    {(["campaigns", "content", "approvals", "leads", "experiments"] as const).map(
                      (key) => (
                        <div key={key} className="rounded-lg bg-muted/50 p-3">
                          <p className="text-xs capitalize text-muted-foreground">{key}</p>
                          <p className="mt-1 text-xl font-semibold tabular-nums">
                            {metrics[key]?.total ?? 0}
                          </p>
                        </div>
                      ),
                    )}
                  </div>
                  <p className="mt-3 text-xs text-muted-foreground">
                    AI draft generation events recorded:{" "}
                    {metrics.aiDraftGenerationEventsRecorded ?? metrics.aiDraftsGenerated ?? 0}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </section>
      <p className="mt-8 text-xs text-muted-foreground">
        Revenue, CAC, conversion, activation and retention are not displayed until their source
        systems are connected and validated. Snapshots are historical records and are not edited
        when underlying data changes.
      </p>
    </Page>
  );
}
