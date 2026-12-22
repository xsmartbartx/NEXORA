import { and, eq } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import { db, growthReportSnapshots } from "@nexora/database";
import { logEvent } from "@nexora/telemetry";
import {
  REPORT_EXPORT_AUDIT_FAILED_EVENT,
  REPORT_EXPORT_FAILED_ACTION,
  REPORT_EXPORTED_ACTION,
  type ExportFormat,
  isReportId,
  parseExportFormat,
  snapshotToCsv,
} from "../../report-export";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { orgId, userId } = await requireOrg();
  const { id } = await context.params;
  if (!isReportId(id)) {
    return Response.json({ error: "Report not found" }, { status: 404 });
  }

  const url = new URL(request.url);
  const format = parseExportFormat(url.searchParams.get("format"));
  if (!format) {
    return Response.json({ error: "Unsupported export format" }, { status: 400 });
  }

  const startedAt = performance.now();
  let prepared: Awaited<ReturnType<typeof prepareExport>>;
  try {
    prepared = await prepareExport(id, orgId, format);
  } catch (error) {
    const durationMs = Math.round(performance.now() - startedAt);
    const errorName = errorNameOf(error);
    console.error(
      JSON.stringify({
        event: REPORT_EXPORT_FAILED_ACTION,
        orgId,
        reportId: id,
        format,
        errorName,
      }),
    );
    // Best effort: when the database itself is the failure, this write fails too and the
    // stdout line above is the only trace.
    await logEvent({
      orgId,
      actorId: userId,
      action: REPORT_EXPORT_FAILED_ACTION,
      resourceType: "growth_report_snapshot",
      resourceId: id,
      outcome: "failure",
      metadata: { format, durationMs, errorName },
    }).catch(() => undefined);
    throw error;
  }

  if (!prepared) return Response.json({ error: "Report not found" }, { status: 404 });
  const { reportId, body } = prepared;

  // Every export is audited, with its size and how long the lookup and serialising took (the
  // metrics behind the growth-report alerts in infrastructure/docker/monitoring). No report
  // data is copied. Best effort: the download never depends on this write, as before the audit
  // existed; a failed write leaves only the stdout line.
  await logEvent({
    orgId,
    actorId: userId,
    action: REPORT_EXPORTED_ACTION,
    resourceType: "growth_report_snapshot",
    resourceId: reportId,
    metadata: {
      format,
      bytes: Buffer.byteLength(body, "utf8"),
      durationMs: Math.round(performance.now() - startedAt),
    },
  }).catch((error: unknown) => {
    console.error(
      JSON.stringify({
        event: REPORT_EXPORT_AUDIT_FAILED_EVENT,
        orgId,
        reportId,
        format,
        errorName: errorNameOf(error),
      }),
    );
  });

  return new Response(body, {
    headers: {
      "Content-Type":
        format === "json" ? "application/json; charset=utf-8" : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="nexora-growth-report-${reportId}.${format}"`,
      "Cache-Control": "private, no-store",
    },
  });
}

/** The org's report serialised in the requested format, or null when it has no such report. */
async function prepareExport(id: string, orgId: string, format: ExportFormat) {
  const [report] = await db
    .select({
      id: growthReportSnapshots.id,
      title: growthReportSnapshots.title,
      reportType: growthReportSnapshots.reportType,
      periodStart: growthReportSnapshots.periodStart,
      periodEnd: growthReportSnapshots.periodEnd,
      snapshot: growthReportSnapshots.snapshot,
      schemaVersion: growthReportSnapshots.schemaVersion,
      createdAt: growthReportSnapshots.createdAt,
    })
    .from(growthReportSnapshots)
    .where(and(eq(growthReportSnapshots.id, id), eq(growthReportSnapshots.orgId, orgId)))
    .limit(1);
  if (!report) return null;

  const body =
    format === "json"
      ? JSON.stringify(
          {
            id: report.id,
            title: report.title,
            reportType: report.reportType,
            periodStart: report.periodStart.toISOString(),
            periodEnd: report.periodEnd.toISOString(),
            schemaVersion: report.schemaVersion,
            createdAt: report.createdAt.toISOString(),
            snapshot: report.snapshot,
          },
          null,
          2,
        )
      : snapshotToCsv(report.snapshot);
  return { reportId: report.id, body };
}

function errorNameOf(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}
