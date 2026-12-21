import { and, eq } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import { db, growthReportSnapshots } from "@nexora/database";
import { isReportId, parseExportFormat, snapshotToCsv } from "../../report-export";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { orgId } = await requireOrg();
  const { id } = await context.params;
  if (!isReportId(id)) {
    return Response.json({ error: "Report not found" }, { status: 404 });
  }

  const url = new URL(request.url);
  const format = parseExportFormat(url.searchParams.get("format"));
  if (!format) {
    return Response.json({ error: "Unsupported export format" }, { status: 400 });
  }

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
  if (format === "json") {
    return new Response(
      JSON.stringify(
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
      ),
      {
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}.json"`,
          "Cache-Control": "private, no-store",
        },
      },
    );
  }

  const csv = snapshotToCsv(report.snapshot);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
