/** Pure helpers for Growth report exports, unit-tested in report-export.test.ts. */

const REPORT_ID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

export type ExportFormat = "json" | "csv";

export function isReportId(id: string): boolean {
  return REPORT_ID_PATTERN.test(id);
}

export function parseExportFormat(value: string | null): ExportFormat | null {
  const format = value ?? "json";
  return format === "json" || format === "csv" ? format : null;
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
