import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

const captured: { groupBy?: SQL } = {};

vi.mock("@nexora/database", async () => {
  const { auditEvents } = await import("../../database/src/schema");
  return {
    auditEvents,
    db: {
      select: () => ({
        from: () => ({
          where: () => ({
            groupBy: (bucket: SQL) => {
              captured.groupBy = bucket;
              return {
                orderBy: async () => [
                  { day: "2026-12-12", value: 3 },
                  { day: "2026-12-13", value: 1 },
                ],
              };
            },
          }),
        }),
      }),
    },
  };
});

import {
  countOrgEventsByDay,
  logEventWithExecutor,
  startOfCurrentBillingPeriod,
} from "./index";

afterEach(() => {
  vi.useRealTimers();
});

describe("startOfCurrentBillingPeriod", () => {
  it("is midnight UTC on the first of the current month", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-13T23:59:00-05:00"));
    expect(startOfCurrentBillingPeriod().toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  it("rolls over to the new month by UTC, not by the server's local time", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2027-01-01T00:30:00Z"));
    expect(startOfCurrentBillingPeriod().toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("countOrgEventsByDay", () => {
  it("maps rows to { day, count }", async () => {
    const rows = await countOrgEventsByDay("org_1", "sentinel.scan.completed", new Date());
    expect(rows).toEqual([
      { day: "2026-12-12", count: 3 },
      { day: "2026-12-13", count: 1 },
    ]);
  });

  it("buckets by the UTC day, whatever the database session's time zone", async () => {
    await countOrgEventsByDay("org_1", "sentinel.scan.completed", new Date());
    const { sql } = new PgDialect().sqlToQuery(captured.groupBy!);
    expect(sql).toBe(`date_trunc('day', "audit_events"."created_at" AT TIME ZONE 'UTC')`);
  });
});

describe("logEventWithExecutor", () => {
  it("writes audit data through the supplied transaction executor", async () => {
    const values = vi.fn().mockResolvedValue(undefined);
    const insert = vi.fn().mockReturnValue({ values });
    const executor = { insert } as unknown as Parameters<typeof logEventWithExecutor>[1];

    await logEventWithExecutor(
      {
        orgId: "org_test",
        actorId: "user_test",
        action: "console.growth.report.snapshot_created",
        resourceType: "growth_report_snapshot",
        resourceId: "3f2b8c1e-9a4d-4b6e-8f10-2c3d4e5f6a7b",
        metadata: { reportType: "weekly_growth" },
      },
      executor,
    );

    expect(insert).toHaveBeenCalledWith((await import("@nexora/database")).auditEvents);
    expect(values).toHaveBeenCalledWith({
      orgId: "org_test",
      actorId: "user_test",
      action: "console.growth.report.snapshot_created",
      resourceType: "growth_report_snapshot",
      resourceId: "3f2b8c1e-9a4d-4b6e-8f10-2c3d4e5f6a7b",
      outcome: "success",
      metadata: { reportType: "weekly_growth" },
    });
  });
});
