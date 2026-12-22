import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  auditEvents,
  db,
  growthApprovals,
  growthCampaigns,
  growthContentItems,
  growthContentVersions,
  growthLeads,
  growthReportDeliveries,
  growthReportSchedules,
  growthReportSnapshots,
  growthReportSubscribers,
  growthSettings,
  growthWorkflowRuns,
} from "@nexora/database";
import { purgeOrganizationData } from "@nexora/billing";
import { sendDueDeliveries } from "./deliveries";
import { queueGrowthEvent, sendDueEvents } from "./events";
import { EmailError, type sendEmail } from "./mailer";
import { applyReportRetention, runDueSchedules } from "./schedule";

/**
 * Runs against a real, migrated Postgres: claims, the snapshot trigger and the
 * cascades live in the database. CI's migrations job sets GROWTH_TEST_DATABASE;
 * a plain `npm test` skips this file.
 */
const ORG = "org_growth_test";
const OTHER = "org_growth_other";
const NOW = new Date("2026-12-23T09:00:00Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

async function clean() {
  await purgeOrganizationData(ORG);
  await purgeOrganizationData(OTHER);
}

describe.skipIf(!process.env.GROWTH_TEST_DATABASE)("Growth worker on Postgres", () => {
  beforeEach(async () => {
    vi.unstubAllEnvs();
    vi.stubEnv("POSTMARK_SERVER_TOKEN", "t");
    vi.stubEnv("GROWTH_EMAIL_FROM", "reports@example.com");
    vi.stubEnv("GROWTH_WEBHOOK_URL", "https://n8n.example.com/webhook/growth");
    vi.stubEnv("GROWTH_WEBHOOK_TOKEN", "token");
    vi.stubEnv("GROWTH_WEBHOOK_ORG_ID", ORG);
    await clean();
  });
  afterAll(clean);

  const schedule = (orgId: string, reportType = "weekly_growth", enabled = true) =>
    db.insert(growthReportSchedules).values({ orgId, reportType, enabled, updatedBy: "user_a" });
  const reports = (orgId: string) =>
    db.select().from(growthReportSnapshots).where(eq(growthReportSnapshots.orgId, orgId));
  const deliveries = () =>
    db.select().from(growthReportDeliveries).where(eq(growthReportDeliveries.orgId, ORG));
  const runs = () => db.select().from(growthWorkflowRuns).where(eq(growthWorkflowRuns.orgId, ORG));
  const addLead = async (orgId: string, createdAt: Date) => {
    const [lead] = await db
      .insert(growthLeads)
      .values({ orgId, email: "jane@acme.com", createdBy: "user_a", createdAt })
      .returning();
    return lead!;
  };

  it("creates one report per organisation and period, even when two runs overlap", async () => {
    await schedule(ORG);
    await schedule(OTHER, "monthly_growth", false);
    await addLead(ORG, new Date("2026-12-16T12:00:00Z"));
    await addLead(ORG, new Date("2026-12-21T00:00:00Z")); // the next week's
    await addLead(OTHER, new Date("2026-12-16T12:00:00Z"));

    const results = await Promise.all([runDueSchedules(NOW), runDueSchedules(NOW)]);
    expect(results.map((r) => r.failed)).toEqual([0, 0]);
    await runDueSchedules(later(60));

    const [report, ...more] = await reports(ORG);
    expect(more).toEqual([]);
    expect(await reports(OTHER)).toEqual([]);
    expect(report).toMatchObject({
      title: "Weekly Growth Report · 2026-12-20",
      periodStart: new Date("2026-12-14T00:00:00Z"),
      periodEnd: new Date("2026-12-20T23:59:59.999Z"),
    });
    expect((report!.snapshot as { metrics: { leads: unknown } }).metrics.leads).toEqual({
      total: 1,
      byStage: [{ stage: "new", total: 1 }],
    });
    const audit = await db.select().from(auditEvents).where(eq(auditEvents.orgId, ORG));
    expect(audit.map((e) => e.action)).toEqual(["console.growth.report.snapshot_created"]);
    // Monitoring's slow-report alert reads this (infrastructure/docker/monitoring).
    expect(audit[0]?.metadata).toMatchObject({ durationMs: expect.any(Number) });

    await runDueSchedules(later(7 * 24 * 60));
    expect(await reports(ORG)).toHaveLength(2);
  });

  it("emails current members once and drops people who left", async () => {
    await schedule(ORG);
    await db.insert(growthReportSubscribers).values([
      { orgId: ORG, userId: "user_member" },
      { orgId: ORG, userId: "user_left" },
    ]);
    await runDueSchedules(NOW);

    const send = vi.fn<typeof sendEmail>(async () => {});
    const lookUpEmail = async (_org: string, userId: string) =>
      userId === "user_member" ? "member@example.com" : null;
    await sendDueDeliveries(new Date(), { lookUpEmail, send });
    await sendDueDeliveries(later(60 * 24 * 60), { lookUpEmail, send });

    expect(send.mock.calls.map(([message]) => message.to)).toEqual(["member@example.com"]);
    expect((await deliveries()).map((d) => [d.userId, d.status]).sort()).toEqual([
      ["user_left", "skipped"],
      ["user_member", "sent"],
    ]);
    const subscribers = await db
      .select({ userId: growthReportSubscribers.userId })
      .from(growthReportSubscribers)
      .where(eq(growthReportSubscribers.orgId, ORG));
    expect(subscribers).toEqual([{ userId: "user_member" }]);
  });

  it("retries a failed email later, and gives up at once on a dead address", async () => {
    await schedule(ORG);
    await db.insert(growthReportSubscribers).values({ orgId: ORG, userId: "user_member" });
    await runDueSchedules(NOW);
    const start = new Date();
    const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);
    const lookUpEmail = async () => "member@example.com";

    const outage = vi.fn(async () => {
      throw new Error("Clerk is down");
    });
    await sendDueDeliveries(start, { lookUpEmail: outage, send: async () => {} });
    await sendDueDeliveries(at(9), { lookUpEmail: outage, send: async () => {} });
    expect(outage).toHaveBeenCalledTimes(1);
    expect(await deliveries()).toMatchObject([
      { status: "pending", attemptCount: 1, errorCode: "recipient_lookup" },
    ]);

    const bounce = async () => {
      throw new EmailError("postmark_406", false);
    };
    await sendDueDeliveries(at(11), { lookUpEmail, send: bounce });
    expect(await deliveries()).toMatchObject([
      { status: "failed", attemptCount: 2, errorCode: "postmark_406" },
    ]);
  });

  it("queues no emails while email is not set up", async () => {
    vi.stubEnv("POSTMARK_SERVER_TOKEN", "");
    await schedule(ORG);
    await db.insert(growthReportSubscribers).values({ orgId: ORG, userId: "user_member" });
    await runDueSchedules(NOW);
    expect(await reports(ORG)).toHaveLength(1);
    expect(await deliveries()).toEqual([]);
  });

  it("sends the lead's current state to the connected organisation's webhook only", async () => {
    const lead = await addLead(ORG, NOW);
    const event = { resourceId: lead.id, actorId: "user_a", trigger: "manual" } as const;
    await queueGrowthEvent(db, { ...event, orgId: ORG, event: "lead.created" });
    await queueGrowthEvent(db, { ...event, orgId: OTHER, event: "lead.created" });
    await db.update(growthLeads).set({ stage: "qualified" }).where(eq(growthLeads.id, lead.id));

    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}"));
    await sendDueEvents(new Date(), fetchImpl);
    await sendDueEvents(later(60 * 24 * 60), fetchImpl);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe("https://n8n.example.com/webhook/growth");
    expect(init!.headers).toMatchObject({ Authorization: "Bearer token" });
    const [run] = await runs();
    expect(JSON.parse(init!.body as string)).toMatchObject({
      id: run!.id,
      event: "lead.created",
      organizationId: ORG,
      data: { email: "jane@acme.com", stage: "qualified", consentStatus: "unknown" },
    });
    expect(run).toMatchObject({ status: "succeeded", attemptCount: 1 });
  });

  it("sends organisation-scoped campaign lifecycle metadata", async () => {
    const [campaign] = await db
      .insert(growthCampaigns)
      .values({
        orgId: ORG,
        name: "Winter launch",
        objective: "Qualified product demos",
        status: "planned",
        ownerId: "user_a",
        currency: "EUR",
      })
      .returning();
    await queueGrowthEvent(db, {
      orgId: ORG,
      event: "campaign.created",
      resourceId: campaign!.id,
      actorId: "user_a",
      trigger: "manual",
    });

    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}"));
    await sendDueEvents(new Date(Date.now() + 1000), fetchImpl);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchImpl.mock.calls[0]![1]!.body as string)).toMatchObject({
      event: "campaign.created",
      organizationId: ORG,
      data: {
        id: campaign!.id,
        name: "Winter launch",
        objective: "Qualified product demos",
        status: "planned",
        currency: "EUR",
      },
    });
    expect((await runs())[0]).toMatchObject({ status: "succeeded" });
  });

  it("sends approved content metadata only after a human approval", async () => {
    const [item] = await db
      .insert(growthContentItems)
      .values({
        orgId: ORG,
        title: "Launch announcement",
        contentType: "social_post",
        channel: "linkedin",
        status: "approved",
        createdBy: "user_a",
      })
      .returning();
    const [version] = await db
      .insert(growthContentVersions)
      .values({
        orgId: ORG,
        contentItemId: item!.id,
        version: 1,
        body: "This draft body must not leave Console in an approval event.",
        createdBy: "user_a",
      })
      .returning();
    const [approval] = await db
      .insert(growthApprovals)
      .values({
        orgId: ORG,
        contentVersionId: version!.id,
        status: "approved",
        requestedBy: "user_a",
        reviewedBy: "user_reviewer",
        reviewedAt: NOW,
      })
      .returning();
    await queueGrowthEvent(db, {
      orgId: ORG,
      event: "content.approved",
      resourceId: approval!.id,
      actorId: "user_reviewer",
      trigger: "approval",
    });

    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}"));
    await sendDueEvents(new Date(Date.now() + 1000), fetchImpl);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(fetchImpl.mock.calls[0]![1]!.body as string);
    expect(payload).toMatchObject({
      event: "content.approved",
      organizationId: ORG,
      data: {
        approvalId: approval!.id,
        contentVersionId: version!.id,
        title: "Launch announcement",
        channel: "linkedin",
        version: 1,
        approvedBy: "user_reviewer",
      },
    });
    expect(payload.data).not.toHaveProperty("body");
    expect((await runs())[0]).toMatchObject({ triggerType: "approval", status: "succeeded" });
  });

  it("cancels an approval event when its version is no longer the approved latest version", async () => {
    const [item] = await db
      .insert(growthContentItems)
      .values({
        orgId: ORG,
        title: "Superseded announcement",
        contentType: "social_post",
        channel: "linkedin",
        status: "approved",
        createdBy: "user_a",
      })
      .returning();
    const [version] = await db
      .insert(growthContentVersions)
      .values({
        orgId: ORG,
        contentItemId: item!.id,
        version: 1,
        body: "Old body",
        createdBy: "user_a",
      })
      .returning();
    const [approval] = await db
      .insert(growthApprovals)
      .values({
        orgId: ORG,
        contentVersionId: version!.id,
        status: "approved",
        requestedBy: "user_a",
        reviewedBy: "user_reviewer",
        reviewedAt: NOW,
      })
      .returning();
    await queueGrowthEvent(db, {
      orgId: ORG,
      event: "content.approved",
      resourceId: approval!.id,
      actorId: "user_reviewer",
      trigger: "approval",
    });
    await db.insert(growthContentVersions).values({
      orgId: ORG,
      contentItemId: item!.id,
      version: 2,
      body: "A new draft that needs approval",
      createdBy: "user_a",
    });
    await db
      .update(growthContentItems)
      .set({ status: "draft" })
      .where(eq(growthContentItems.id, item!.id));

    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}"));
    await sendDueEvents(new Date(Date.now() + 1000), fetchImpl);

    expect(fetchImpl).not.toHaveBeenCalled();
    expect((await runs())[0]).toMatchObject({
      status: "cancelled",
      errorCode: "resource_not_eligible",
    });
  });

  it("tells the receiver which lead was deleted, and nothing else about it", async () => {
    const lead = await addLead(ORG, NOW);
    const event = {
      orgId: ORG,
      resourceId: lead.id,
      actorId: "user_a",
      trigger: "manual",
    } as const;
    await queueGrowthEvent(db, { ...event, event: "lead.updated" });
    await db.delete(growthLeads).where(eq(growthLeads.id, lead.id));
    await queueGrowthEvent(db, { ...event, event: "lead.deleted" });

    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}"));
    // Postgres keeps microseconds, so an event queued this very millisecond is not due yet.
    await sendDueEvents(new Date(Date.now() + 1000), fetchImpl);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchImpl.mock.calls[0]![1]!.body as string)).toMatchObject({
      event: "lead.deleted",
      data: { id: lead.id },
    });
    expect((await runs()).map((run) => run.status).sort()).toEqual(["cancelled", "succeeded"]);
  });

  it("stops after five failed attempts and keeps the event for a manual retry", async () => {
    await queueGrowthEvent(db, {
      orgId: ORG,
      event: "test",
      actorId: "user_a",
      trigger: "manual",
    });
    const down = vi.fn(async () => new Response("", { status: 503 }));
    const start = Date.now();
    for (let hour = 0; hour < 24; hour += 1) {
      await sendDueEvents(new Date(start + hour * 3_600_000), down);
    }
    expect(down).toHaveBeenCalledTimes(5);
    expect(await runs()).toMatchObject([
      { status: "dead_letter", attemptCount: 5, errorCode: "http_503" },
    ]);
  });

  it("keeps snapshots immutable except for the retention an organisation chose", async () => {
    await schedule(ORG);
    await schedule(OTHER);
    await runDueSchedules(NOW);
    const old = sql`delete from growth_report_snapshots where org_id = ${ORG}`;
    await expect(db.execute(old)).rejects.toThrow();
    await expect(
      db.transaction(async (tx) => {
        await tx.execute(sql`set local nexora.growth_report_purge = 'on'`);
        await tx.execute(sql`update growth_report_snapshots set title = 'x'`);
      }),
    ).rejects.toThrow();

    await db
      .insert(growthSettings)
      .values({ orgId: ORG, reportRetentionDays: 90, updatedBy: "user_a" });
    const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);
    expect(await applyReportRetention(inDays(89))).toBe(0);
    expect(await applyReportRetention(inDays(91))).toBe(1);
    expect(await reports(ORG)).toEqual([]);
    expect(await reports(OTHER)).toHaveLength(1);
    // The permission ended with the transaction that asked for it.
    await expect(
      db.execute(sql`delete from growth_report_snapshots where org_id = ${OTHER}`),
    ).rejects.toThrow();
  });

  it("deletes everything of a closed organisation and nothing of another", async () => {
    for (const orgId of [ORG, OTHER]) {
      await schedule(orgId);
      await addLead(orgId, NOW);
    }
    await db.insert(growthReportSubscribers).values({ orgId: ORG, userId: "user_member" });
    await runDueSchedules(NOW);

    await purgeOrganizationData(ORG);

    expect(await reports(ORG)).toEqual([]);
    expect(await deliveries()).toEqual([]);
    expect(await db.select().from(growthLeads).where(eq(growthLeads.orgId, ORG))).toEqual([]);
    expect(await reports(OTHER)).toHaveLength(1);
    expect(await db.select().from(growthLeads).where(eq(growthLeads.orgId, OTHER))).toHaveLength(1);
  });
});
