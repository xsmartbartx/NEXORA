import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const limit = vi.fn();
  const where = vi.fn(() => ({ limit }));
  const from = vi.fn(() => ({ where }));
  const select = vi.fn(() => ({ from }));
  return { select, from, where, limit, logEvent: vi.fn() };
});

vi.mock("@nexora/auth/server", () => ({
  requireOrg: vi.fn(async () => ({ orgId: "org_1", userId: "user_1" })),
}));
vi.mock("@nexora/database", () => ({
  db: { select: mocks.select },
  growthReportSnapshots: new Proxy({}, { get: (_target, column) => `col:${String(column)}` }),
}));
vi.mock("@nexora/telemetry", () => ({ logEvent: mocks.logEvent }));
vi.mock("drizzle-orm", () => ({
  and: (...conditions: unknown[]) => ({ and: conditions }),
  eq: (column: unknown, value: unknown) => ({ eq: [column, value] }),
}));

const { GET } = await import("./route");

const REPORT_ID = "3f2b8c1e-9a4d-4e7f-8b2a-1c5d6e7f8a9b";

/** The shape createGrowthReportAction stores (schema v2), trimmed to a few metrics. */
const storedReport = {
  id: REPORT_ID,
  title: "Weekly Growth Report · 2026-12-21",
  reportType: "weekly_growth",
  periodStart: new Date("2026-12-15T00:00:00.000Z"),
  periodEnd: new Date("2026-12-21T23:59:59.999Z"),
  schemaVersion: 2,
  createdAt: new Date("2026-12-21T22:16:59.230Z"),
  snapshot: {
    metrics: {
      campaigns: { total: 3, byStatus: [{ status: "active", total: 3 }] },
      leads: { total: 1, byStage: [{ stage: "new", total: 1 }] },
      aiDraftGenerationEventsRecorded: 2,
    },
    sourceCoverage: { crm: "not_connected" },
    limitations: ["=SUM(A1) is not a formula here"],
  },
};

function request(format?: string) {
  const query = format === undefined ? "" : `?format=${format}`;
  return GET(new Request(`https://console.example/growth/reports/${REPORT_ID}/export${query}`), {
    params: Promise.resolve({ id: REPORT_ID }),
  });
}

describe("GET /growth/reports/[id]/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.limit.mockResolvedValue([storedReport]);
    mocks.logEvent.mockResolvedValue(undefined);
  });

  it("exports JSON with the stored snapshot unchanged and audits it", async () => {
    const response = await request("json");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="nexora-growth-report-${REPORT_ID}.json"`,
    );
    expect(response.headers.get("cache-control")).toBe("private, no-store");

    const text = await response.text();
    expect(JSON.parse(text)).toEqual({
      id: REPORT_ID,
      title: storedReport.title,
      reportType: "weekly_growth",
      periodStart: "2026-12-15T00:00:00.000Z",
      periodEnd: "2026-12-21T23:59:59.999Z",
      schemaVersion: 2,
      createdAt: "2026-12-21T22:16:59.230Z",
      snapshot: storedReport.snapshot,
    });

    expect(mocks.logEvent).toHaveBeenCalledTimes(1);
    expect(mocks.logEvent).toHaveBeenCalledWith({
      orgId: "org_1",
      actorId: "user_1",
      action: "console.growth.report.exported",
      resourceType: "growth_report_snapshot",
      resourceId: REPORT_ID,
      metadata: {
        format: "json",
        bytes: Buffer.byteLength(text, "utf8"),
        durationMs: expect.any(Number),
      },
    });
  });

  it("defaults to JSON when no format is given", async () => {
    const response = await request();
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
  });

  it("exports CSV with one row per metric and neutralised formulas", async () => {
    const response = await request("csv");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="nexora-growth-report-${REPORT_ID}.csv"`,
    );

    const text = await response.text();
    expect(text.split("\r\n")).toEqual([
      '"metric","value"',
      '"metrics.campaigns.total","3"',
      '"metrics.campaigns.byStatus","[{""status"":""active"",""total"":3}]"',
      '"metrics.leads.total","1"',
      '"metrics.leads.byStage","[{""stage"":""new"",""total"":1}]"',
      '"metrics.aiDraftGenerationEventsRecorded","2"',
      '"sourceCoverage.crm","not_connected"',
      '"limitations","[""=SUM(A1) is not a formula here""]"',
    ]);
    expect(mocks.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "console.growth.report.exported",
        metadata: expect.objectContaining({ format: "csv", bytes: Buffer.byteLength(text) }),
      }),
    );
  });

  it("only reads the report inside the caller's organisation", async () => {
    await request("json");
    expect(mocks.where).toHaveBeenCalledWith({
      and: [{ eq: ["col:id", REPORT_ID] }, { eq: ["col:orgId", "org_1"] }],
    });
  });

  it("answers 404 without touching the database for a malformed id", async () => {
    const response = await GET(new Request("https://console.example/x"), {
      params: Promise.resolve({ id: "not-a-uuid" }),
    });
    expect(response.status).toBe(404);
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.logEvent).not.toHaveBeenCalled();
  });

  it("rejects unsupported formats", async () => {
    const response = await request("xlsx");
    expect(response.status).toBe(400);
    expect(mocks.select).not.toHaveBeenCalled();
    expect(mocks.logEvent).not.toHaveBeenCalled();
  });

  it("answers 404 for a report that does not exist and audits nothing", async () => {
    mocks.limit.mockResolvedValue([]);
    const response = await request("csv");
    expect(response.status).toBe(404);
    expect(mocks.logEvent).not.toHaveBeenCalled();
  });

  it("records a failed export and rethrows the error", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.limit.mockRejectedValue(new TypeError("connection reset"));

    await expect(request("csv")).rejects.toThrow("connection reset");

    expect(mocks.logEvent).toHaveBeenCalledWith({
      orgId: "org_1",
      actorId: "user_1",
      action: "console.growth.report.export_failed",
      resourceType: "growth_report_snapshot",
      resourceId: REPORT_ID,
      outcome: "failure",
      metadata: { format: "csv", durationMs: expect.any(Number), errorName: "TypeError" },
    });
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('"event":"console.growth.report.export_failed"'),
    );
    consoleError.mockRestore();
  });

  it("still surfaces the original error when the failure audit cannot be written", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.limit.mockRejectedValue(new Error("select failed"));
    mocks.logEvent.mockRejectedValue(new Error("audit write failed"));

    await expect(request("json")).rejects.toThrow(/^select failed$/);
  });

  it("still returns the download when the export audit cannot be written", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    mocks.logEvent.mockRejectedValue(new Error("read-only transaction"));

    const response = await request("csv");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="nexora-growth-report-${REPORT_ID}.csv"`,
    );
    expect((await response.text()).split("\r\n")[0]).toBe('"metric","value"');
    expect(mocks.logEvent).toHaveBeenCalledTimes(1);
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('"event":"console.growth.report.export_audit_failed"'),
    );
    expect(consoleError).not.toHaveBeenCalledWith(expect.stringContaining("read-only"));
    consoleError.mockRestore();
  });
});
