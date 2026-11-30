import { and, eq } from "drizzle-orm";
import { requireOrg } from "@nexora/auth/server";
import { db, growthReportSnapshots } from "@nexora/database";

function csvCell(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return `"${String(text ?? "").replaceAll('"', '""')}"`;
}

function flatten(value: unknown, prefix = "", rows: [string, unknown][] = []): [string, unknown][] {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, child] of Object.entries(value)) {
      flatten(child, prefix ? `${prefix}.${key}` : key, rows);
    }
  } else {
    rows.push([prefix, value]);
  }
  return rows;
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { orgId } = await requireOrg();
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return Response.json({ error: "Report not found" }, { status: 404 });
  }
  const url = new URL(request.url);
  const format = url.searchParams.get("format") ?? "json";
  if (format !== "json" && format !== "csv") {
    return new Response(JSON.stringify({ error: "Unsupported export format" }), { status: 400 });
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

  if (!report) return new Response(JSON.stringify({ error: "Report not found" }), { status: 404 });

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

  const lines = [["metric", "value"], ...flatten(report.snapshot)];
  const csv = lines.map((row) => row.map(csvCell).join(",")).join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
