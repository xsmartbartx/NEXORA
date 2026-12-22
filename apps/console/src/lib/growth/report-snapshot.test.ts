import { beforeEach, describe, expect, it, vi } from "vitest";

const telemetry = vi.hoisted(() => ({ logEvent: vi.fn(), logEventWithExecutor: vi.fn() }));

const column = () => new Proxy({}, { get: (_target, name) => `col:${String(name)}` });
vi.mock("@nexora/database", () => ({
  auditEvents: column(),
  db: {},
  growthApprovals: column(),
  growthCampaigns: column(),
  growthContentItems: column(),
  growthExperiments: column(),
  growthLeads: column(),
  growthReportSnapshots: column(),
}));
vi.mock("@nexora/telemetry", () => telemetry);
vi.mock("drizzle-orm", () => ({
  and: (...args: unknown[]) => args,
  count: () => "count",
  eq: (...args: unknown[]) => args,
  gte: (...args: unknown[]) => args,
  lt: (...args: unknown[]) => args,
}));

const {
  createReportSnapshot,
  recordReportSnapshotFailure,
  REPORT_SNAPSHOT_CREATED_ACTION,
  REPORT_SNAPSHOT_FAILED_ACTION,
} = await import("./report-snapshot");

/** A transaction whose count queries return the given rows, in the order the snapshot asks. */
function fakeTransaction(results: unknown[][]) {
  const queue = [...results];
  const query = () => {
    const rows = queue.shift() ?? [];
    const chain: Record<string, unknown> = {};
    for (const step of ["from", "where"]) chain[step] = () => chain;
    chain.groupBy = async () => rows;
    chain.then = (resolve: (value: unknown) => void) => resolve(rows);
    return chain;
  };
  const values = vi.fn(() => ({ returning: async () => [{ id: "report_1" }] }));
  return { tx: { select: vi.fn(query), insert: vi.fn(() => ({ values })) }, values };
}

const input = {
  orgId: "org_1",
  actorId: "user_1",
  title: "Weekly Growth Report · 2026-12-21",
  reportType: "weekly_growth",
  period: {
    start: new Date("2026-12-15T00:00:00.000Z"),
    endExclusive: new Date("2026-12-22T00:00:00.000Z"),
  },
};

describe("createReportSnapshot", () => {
  beforeEach(() => vi.clearAllMocks());

  it("stores the counts and audits the report with how long it took", async () => {
    const { tx, values } = fakeTransaction([
      [{ status: "active", total: 2 }],
      [],
      [{ status: "pending", total: 1 }],
      [{ stage: "new", total: 3 }],
      [],
      [{ total: 4 }],
    ]);

    const report = await createReportSnapshot(tx as never, input);

    expect(report).toEqual({ id: "report_1" });
    const stored = (values.mock.calls[0] as unknown[])[0] as {
      snapshot: { metrics: unknown };
    } & Record<string, unknown>;
    expect(stored).toMatchObject({
      orgId: "org_1",
      reportType: "weekly_growth",
      periodStart: input.period.start,
      periodEnd: new Date("2026-12-21T23:59:59.999Z"),
      schemaVersion: 2,
      createdBy: "user_1",
    });
    expect(stored.snapshot.metrics).toEqual({
      campaigns: { total: 2, byStatus: [{ status: "active", total: 2 }] },
      content: { total: 0, byStatus: [] },
      approvals: { total: 1, byStatus: [{ status: "pending", total: 1 }] },
      leads: { total: 3, byStage: [{ stage: "new", total: 3 }] },
      experiments: { total: 0, byStatus: [] },
      aiDraftGenerationEventsRecorded: 4,
    });

    expect(telemetry.logEventWithExecutor).toHaveBeenCalledWith(
      {
        orgId: "org_1",
        actorId: "user_1",
        action: REPORT_SNAPSHOT_CREATED_ACTION,
        resourceType: "growth_report_snapshot",
        resourceId: "report_1",
        metadata: {
          reportType: "weekly_growth",
          periodStart: "2026-12-15T00:00:00.000Z",
          periodEnd: "2026-12-21T23:59:59.999Z",
          durationMs: expect.any(Number),
        },
      },
      tx,
    );
  });
});

describe("recordReportSnapshotFailure", () => {
  beforeEach(() => vi.clearAllMocks());

  it("audits the failure with the error class only, never its message", async () => {
    telemetry.logEvent.mockResolvedValue(undefined);
    await recordReportSnapshotFailure({
      orgId: "org_1",
      actorId: "system:growth-scheduler",
      reportType: "monthly_growth",
      durationMs: 1234,
      error: new RangeError("secret detail"),
    });

    expect(telemetry.logEvent).toHaveBeenCalledWith({
      orgId: "org_1",
      actorId: "system:growth-scheduler",
      action: REPORT_SNAPSHOT_FAILED_ACTION,
      resourceType: "growth_report_snapshot",
      outcome: "failure",
      metadata: { reportType: "monthly_growth", durationMs: 1234, errorName: "RangeError" },
    });
    expect(JSON.stringify(telemetry.logEvent.mock.calls)).not.toContain("secret detail");
  });

  it("never throws, so the caller's original error is the one that surfaces", async () => {
    telemetry.logEvent.mockRejectedValue(new Error("database down"));
    await expect(
      recordReportSnapshotFailure({
        orgId: "org_1",
        actorId: "user_1",
        reportType: "custom",
        durationMs: 5,
        error: "not an Error",
      }),
    ).resolves.toBeUndefined();
  });
});
