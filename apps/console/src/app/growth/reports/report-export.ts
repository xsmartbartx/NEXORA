/** Pure helpers for Growth report exports, unit-tested in report-export.test.ts. */

const REPORT_ID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

export type ExportFormat = "json" | "csv";

/**
 * Audit actions of report exports. Monitoring counts them (the postgres-exporter queries in
 * infrastructure/docker/monitoring), so a rename here must be made there too; the
 * monitoring test checks that both sides agree.
 */
export const REPORT_EXPORTED_ACTION = "console.growth.report.exported";
export const REPORT_EXPORT_FAILED_ACTION = "console.growth.report.export_failed";
/** Logged to stdout only, when the export succeeded but its audit event could not be written. */
export const REPORT_EXPORT_AUDIT_FAILED_EVENT = "console.growth.report.export_audit_failed";

export function isReportId(id: string): boolean {
  return REPORT_ID_PATTERN.test(id);
}

export function parseExportFormat(value: string | null): ExportFormat | null {
  if (value === null) return "json";
  return value === "json" || value === "csv" ? value : null;
}

/**
 * Quotes one CSV cell. String text that a spreadsheet would read as a formula is
 * prefixed with an apostrophe so an export can never execute on open.
 */
export function csvCell(value: unknown): string {
  let text: string;
  if (typeof value === "string") {
    text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  } else {
    text = JSON.stringify(value) ?? "";
  }
  return `"${text.replaceAll('"', '""')}"`;
}

/** Flattens nested objects into dotted-path rows; arrays and scalars are leaves. */
export function flattenSnapshot(value: unknown, prefix = ""): [string, unknown][] {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return Object.entries(value).flatMap(([key, child]) =>
      flattenSnapshot(child, prefix ? `${prefix}.${key}` : key),
    );
  }
  return [[prefix, value]];
}

export function snapshotToCsv(snapshot: unknown): string {
  return [["metric", "value"], ...flattenSnapshot(snapshot)]
    .map((row) => row.map(csvCell).join(","))
    .join("\r\n");
}
