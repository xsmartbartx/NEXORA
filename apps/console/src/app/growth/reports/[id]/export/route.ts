import { and, eq } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import { db, growthReportSnapshots } from "@nexora/database";
import { logEvent } from "@nexora/telemetry";
import {
  REPORT_EXPORT_FAILED_ACTION,
  REPORT_EXPORTED_ACTION,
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
  try {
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

    if (!report) return Response.json({ error: "Report not found" }, { status: 404 });

    const filename = `nexora-growth-report-${report.id}`;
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

    // Every export is audited, with its size and how long it took (the metrics behind the
    // growth-report alerts in infrastructure/docker/monitoring). No report data is copied.
    await logEvent({
      orgId,
      actorId: userId,
      action: REPORT_EXPORTED_ACTION,
      resourceType: "growth_report_snapshot",
      resourceId: report.id,
      metadata: {
        format,
        bytes: Buffer.byteLength(body, "utf8"),
        durationMs: Math.round(performance.now() - startedAt),
      },
    });

    return new Response(body, {
      headers: {
        "Content-Type":
          format === "json" ? "application/json; charset=utf-8" : "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}.${format}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    const durationMs = Math.round(performance.now() - startedAt);
    const errorName = error instanceof Error ? error.name : typeof error;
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
}
