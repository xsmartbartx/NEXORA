import { describe, expect, it } from "vitest";
import {
  csvCell,
  flattenSnapshot,
  isReportId,
  parseExportFormat,
  snapshotToCsv,
} from "./report-export";

describe("isReportId", () => {
  it("accepts UUIDs in either case", () => {
    expect(isReportId("3f2b8c1e-9a4d-4b6e-8f10-2c3d4e5f6a7b")).toBe(true);
    expect(isReportId("3F2B8C1E-9A4D-4B6E-8F10-2C3D4E5F6A7B")).toBe(true);
  });

  it.each([
    "",
    "not-a-uuid",
    "3f2b8c1e-9a4d-0b6e-8f10-2c3d4e5f6a7b",
    "3f2b8c1e-9a4d-4b6e-cf10-2c3d4e5f6a7b",
    "3f2b8c1e-9a4d-4b6e-8f10-2c3d4e5f6a7b/../x",
  ])("rejects %j", (id) => {
    expect(isReportId(id)).toBe(false);
  });
});

describe("parseExportFormat", () => {
  it("defaults to JSON and accepts csv", () => {
    expect(parseExportFormat(null)).toBe("json");
    expect(parseExportFormat("json")).toBe("json");
    expect(parseExportFormat("csv")).toBe("csv");
  });

  it("rejects anything else", () => {
    expect(parseExportFormat("xlsx")).toBeNull();
    expect(parseExportFormat("CSV")).toBeNull();
  });
});

describe("csvCell", () => {
  it("quotes strings and doubles embedded quotes", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
  });

  it("serialises non-strings as JSON", () => {
    expect(csvCell(12)).toBe('"12"');
    expect(csvCell(null)).toBe('"null"');
    expect(csvCell(undefined)).toBe('""');
    expect(csvCell([{ status: "draft", total: 2 }])).toBe('"[{""status"":""draft"",""total"":2}]"');
  });

  it("neutralises strings a spreadsheet would run as formulas", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe(`"'=HYPERLINK(1)"`);
    expect(csvCell("+1")).toBe(`"'+1"`);
    expect(csvCell("-1")).toBe(`"'-1"`);
    expect(csvCell("@SUM(A1)")).toBe(`"'@SUM(A1)"`);
  });

  it("leaves negative numbers alone", () => {
    expect(csvCell(-1)).toBe('"-1"');
  });
});

describe("flattenSnapshot", () => {
  it("flattens nested objects into dotted paths and keeps arrays as leaves", () => {
    expect(
      flattenSnapshot({
        schemaVersion: 1,
        metrics: { leads: { total: 3, byStage: [{ stage: "new", total: 3 }] } },
      }),
    ).toEqual([
      ["schemaVersion", 1],
      ["metrics.leads.total", 3],
      ["metrics.leads.byStage", [{ stage: "new", total: 3 }]],
    ]);
  });

  it("returns a single unnamed row for a scalar", () => {
    expect(flattenSnapshot(5)).toEqual([["", 5]]);
  });
});

describe("snapshotToCsv", () => {
  it("writes a header and one CRLF-separated row per metric", () => {
    expect(
      snapshotToCsv({
        metrics: { aiDraftGenerationEventsRecorded: 4 },
        scope: "organisation",
      }),
    ).toBe(
      '"metric","value"\r\n"metrics.aiDraftGenerationEventsRecorded","4"\r\n"scope","organisation"',
    );
  });
});
