import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  auditEvents,
  db,
  growthApprovals,
  growthAutomationOutbox,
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
import { logEventWithExecutor } from "@nexora/telemetry";
import { sendDueDeliveries } from "./deliveries";
import {
  queueGrowthAutomationEvent,
  queueGrowthEvent,
  sendDueEvents,
  sendDueGrowthAutomationEvents,
} from "./events";
import { EmailError, type sendEmail } from "./mailer";
import { getGrowthIntegrations } from "../../app/growth/integrations/actions";
import { applyReportRetention, runDueSchedules } from "./schedule";

/**
 * Runs against a real, migrated Postgres: claims, the snapshot trigger and the
 * cascades live in the database. CI's migrations job sets GROWTH_TEST_DATABASE;
 * a plain `npm test` skips this file.
 */
const ORG = "org_growth_test";
const OTHER = "org_growth_other";
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@nexora/auth/server", () => ({
  requireOrg: async () => ({
    userId: "user_a",
    orgId: "org_growth_test",
    orgRole: "org:admin",
  }),
}));
const NOW = new Date("2026-12-23T09:00:00Z");
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

async function clean() {
  await purgeOrganizationData(ORG);
  await purgeOrganizationData(OTHER);
}

describe.skipIf(!process.env.GROWTH_TEST_DATABASE)("Growth worker on Postgres", () => {
  beforeEach(async () => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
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

  const addCampaign = async () => {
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
    return campaign!;
  };
  const addApprovedContent = async (title: string) => {
    const [item] = await db
      .insert(growthContentItems)
      .values({
        orgId: ORG,
        title,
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
        body: "This private draft body must never be sent.",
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
        requestedAt: new Date(NOW.getTime() - 60_000),
      })
      .returning();
    return { item: item!, version: version!, approval: approval! };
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

  it("keeps campaign outbox rows isolated from legacy workers and delivers them through the new worker", async () => {
    const campaign = await addCampaign();
    await queueGrowthAutomationEvent(db, {
      orgId: ORG,
      event: "campaign.created",
      resourceId: campaign.id,
      actorId: "user_a",
      trigger: "manual",
    });

    const legacyFetch = vi.fn<typeof fetch>(async () => new Response("{}"));
    await sendDueEvents(new Date(Date.now() + 1000), legacyFetch);
    expect(legacyFetch).not.toHaveBeenCalled();
    expect(await db.select().from(growthAutomationOutbox)).toMatchObject([
      { status: "queued", event: "campaign.created" },
    ]);

    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}"));
    await sendDueGrowthAutomationEvents(new Date(Date.now() + 1000), fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchImpl.mock.calls[0]![1]!.body as string)).toMatchObject({
      event: "campaign.created",
      organizationId: ORG,
      data: { id: campaign.id, name: "Winter launch", status: "planned" },
    });
    expect((await db.select().from(growthAutomationOutbox))[0]).toMatchObject({
      status: "succeeded",
      attemptCount: 1,
    });
  });

  it("delivers an approval request even when a reviewer approves it before the worker runs", async () => {
    const { approval } = await addApprovedContent("Fast-reviewed announcement");
    await queueGrowthAutomationEvent(db, {
      orgId: ORG,
      event: "content.approval_requested",
      resourceId: approval.id,
      actorId: "user_a",
      trigger: "approval",
    });

    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}"));
    await sendDueGrowthAutomationEvents(new Date(Date.now() + 1000), fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(fetchImpl.mock.calls[0]![1]!.body as string);
    expect(payload.event).toBe("content.approval_requested");
    expect(payload.data.approvalStatus).toBe("approved");
    expect(payload.data.approvedBy).toBe("user_reviewer");
    expect(payload.data).not.toHaveProperty("body");
  });

  it("sends only the newest approval cycle for an approved content version", async () => {
    const { version, approval: firstApproval } = await addApprovedContent("Approved announcement");
    const [secondApproval] = await db
      .insert(growthApprovals)
      .values({
        orgId: ORG,
        contentVersionId: version.id,
        status: "approved",
        requestedBy: "user_a",
        reviewedBy: "user_second_reviewer",
        reviewedAt: new Date(NOW.getTime() + 1000),
        requestedAt: new Date(NOW.getTime() + 500),
      })
      .returning();
    await queueGrowthAutomationEvent(db, {
      orgId: ORG,
      event: "content.approved",
      resourceId: firstApproval.id,
      actorId: "user_reviewer",
      trigger: "approval",
    });
    await queueGrowthAutomationEvent(db, {
      orgId: ORG,
      event: "content.approved",
      resourceId: secondApproval!.id,
      actorId: "user_second_reviewer",
      trigger: "approval",
    });

    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}"));
    await sendDueGrowthAutomationEvents(new Date(Date.now() + 2000), fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(fetchImpl.mock.calls[0]![1]!.body as string);
    expect(payload.data.approvalId).toBe(secondApproval!.id);
    expect(payload.data.approvedBy).toBe("user_second_reviewer");
    expect(payload.data).not.toHaveProperty("body");
    expect(
      (await db.select().from(growthAutomationOutbox)).map((row) => row.status).sort(),
    ).toEqual(["cancelled", "succeeded"]);
  });

  it("moves an expired final worker claim to a retryable dead letter", async () => {
    const campaign = await addCampaign();
    await db.insert(growthAutomationOutbox).values({
      orgId: ORG,
      event: "campaign.created",
      resourceType: "growth_campaign",
      resourceId: campaign.id,
      actorId: "user_a",
      triggerType: "manual",
      status: "running",
      idempotencyKey: "crashed-final-attempt",
      attemptCount: 5,
      maxAttempts: 5,
      availableAt: new Date(Date.now() - 60_000),
    });

    const fetchImpl = vi.fn<typeof fetch>(async () => new Response("{}"));
    await sendDueGrowthAutomationEvents(new Date(), fetchImpl);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect((await db.select().from(growthAutomationOutbox))[0]).toMatchObject({
      status: "dead_letter",
      errorCode: "worker_lost_after_final_attempt",
    });
  });

  it("retries an automation event the receiver refuses, and gives up after five attempts", async () => {
    const campaign = await addCampaign();
    await queueGrowthAutomationEvent(db, {
      orgId: ORG,
      event: "campaign.updated",
      resourceId: campaign.id,
      actorId: "user_a",
      trigger: "manual",
    });
    const down = vi.fn(async () => new Response("", { status: 503 }));
    const start = Date.now() + 1000;
    await sendDueGrowthAutomationEvents(new Date(start), down);
    expect(await db.select().from(growthAutomationOutbox)).toMatchObject([
      { status: "failed", attemptCount: 1, errorCode: "http_503", finishedAt: null },
    ]);
    // Not due again for ten minutes.
    await sendDueGrowthAutomationEvents(new Date(start + 9 * 60_000), down);
    expect(down).toHaveBeenCalledTimes(1);

    for (let hour = 1; hour < 24; hour += 1) {
      await sendDueGrowthAutomationEvents(new Date(start + hour * 3_600_000), down);
    }
    expect(down).toHaveBeenCalledTimes(5);
    expect(await db.select().from(growthAutomationOutbox)).toMatchObject([
      { status: "dead_letter", attemptCount: 5, errorCode: "http_503" },
    ]);
  });

  it.each([
    {
      name: "lead and report events",
      queue: () =>
        queueGrowthEvent(db, { orgId: ORG, event: "test", actorId: "user_a", trigger: "manual" }),
      send: sendDueEvents,
      rows: runs,
    },
    {
      name: "campaign and approval events",
      queue: async () =>
        queueGrowthAutomationEvent(db, {
          orgId: ORG,
          event: "campaign.created",
          resourceId: (await addCampaign()).id,
          actorId: "user_a",
          trigger: "manual",
        }),
      send: sendDueGrowthAutomationEvents,
      rows: () => db.select().from(growthAutomationOutbox),
    },
  ])("counts each retry delay from its own claim in a slow batch: $name", async (sender) => {
    await sender.queue();
    await sender.queue();
    const realNow = performance.now.bind(performance);
    let waited = 0;
    vi.spyOn(performance, "now").mockImplementation(() => realNow() + waited);
    const minutes = 60_000;
    const slow = vi.fn(async () => {
      waited += 15 * minutes;
      return new Response("", { status: 503 });
    });
    const start = Date.now() + 1000;
    await sender.send(new Date(start), slow);

    expect(slow).toHaveBeenCalledTimes(2);
    const [first, second] = (await sender.rows())
      .map((row) => row.availableAt.getTime() - start)
      .sort((left, right) => left - right);
    expect(first).toBeGreaterThanOrEqual(10 * minutes);
    expect(first).toBeLessThan(11 * minutes);
    expect(second).toBeGreaterThanOrEqual(25 * minutes);
    expect(second).toBeLessThan(26 * minutes);
  });

  it("drops a late result once the event was given up on, requeued and sent again", async () => {
    const campaign = await addCampaign();
    await db.insert(growthAutomationOutbox).values({
      orgId: ORG,
      event: "campaign.created",
      resourceType: "growth_campaign",
      resourceId: campaign.id,
      actorId: "user_a",
      triggerType: "manual",
      idempotencyKey: "late-result",
      attemptCount: 4,
    });
    const start = Date.now() + 1000;
    const nextDay = new Date(start + 24 * 3_600_000);
    const outbox = () => db.select().from(growthAutomationOutbox);
    const refuse = vi.fn(async () => new Response("", { status: 503 }));

    let givenUp: unknown;
    await sendDueGrowthAutomationEvents(new Date(start), async () => {
      // While this answer is on its way, another worker gives up on the event…
      await sendDueGrowthAutomationEvents(nextDay, refuse);
      givenUp = await outbox();
      // …someone presses Send again, and the new attempt is refused.
      await db
        .update(growthAutomationOutbox)
        .set({ status: "queued", attemptCount: 0, availableAt: nextDay, errorCode: null });
      await sendDueGrowthAutomationEvents(nextDay, refuse);
      return new Response("{}");
    });

    expect(givenUp).toMatchObject([{ status: "dead_letter", attemptCount: 5 }]);
    expect(refuse).toHaveBeenCalledTimes(1);
    expect(await outbox()).toMatchObject([
      { status: "failed", attemptCount: 1, errorCode: "http_503" },
    ]);
  });

  it("lists undelivered events first, however many newer ones there are", async () => {
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    const run = { orgId: ORG, workflowKey: "growth.test", triggerType: "manual", createdBy: "u" };
    const event = {
      orgId: ORG,
      event: "campaign.created",
      resourceType: "growth_campaign",
      resourceId: randomUUID(),
      actorId: "u",
      triggerType: "manual",
    };
    const newer = Array.from({ length: 25 }, (_, i) => ({
      status: "succeeded",
      idempotencyKey: `newer-${i}`,
      createdAt: minutesAgo(i),
    }));
    const old = (days: number) => ({
      status: "dead_letter",
      idempotencyKey: "old",
      createdAt: minutesAgo(days * 24 * 60),
    });
    await db.insert(growthWorkflowRuns).values([...newer, old(3)].map((r) => ({ ...run, ...r })));
    await db
      .insert(growthAutomationOutbox)
      .values([...newer, old(2)].map((r) => ({ ...event, ...r })));

    const { events } = await getGrowthIntegrations();
    expect(events).toHaveLength(20);
    expect(events.slice(0, 3).map((e) => [e.workflowKey, e.status])).toEqual([
      ["growth.campaign.created", "dead_letter"],
      ["growth.test", "dead_letter"],
      [expect.any(String), "succeeded"],
    ]);
    const times = events.slice(2).map((e) => e.createdAt.getTime());
    expect(times).toEqual([...times].sort((left, right) => right - left));
  });

  it("queues no automation event for an organisation other than the webhook's", async () => {
    await queueGrowthAutomationEvent(db, {
      orgId: OTHER,
      event: "campaign.created",
      resourceId: randomUUID(),
      actorId: "user_a",
      trigger: "manual",
    });
    expect(await db.select().from(growthAutomationOutbox)).toEqual([]);
  });

  it("leaves neither the audit row nor the event when the change is rolled back", async () => {
    const campaign = await addCampaign();
    const change = (fail: boolean) =>
      db.transaction(async (tx) => {
        await logEventWithExecutor(
          {
            orgId: ORG,
            actorId: "user_a",
            action: "console.growth.campaign.updated",
            resourceType: "growth_campaign",
            resourceId: campaign.id,
          },
          tx,
        );
        await queueGrowthAutomationEvent(tx, {
          orgId: ORG,
          event: "campaign.updated",
          resourceId: campaign.id,
          actorId: "user_a",
          trigger: "manual",
        });
        if (fail) throw new Error("change failed");
      });
    const audit = () => db.select().from(auditEvents).where(eq(auditEvents.orgId, ORG));

    await expect(change(true)).rejects.toThrow("change failed");
    expect(await audit()).toEqual([]);
    expect(await db.select().from(growthAutomationOutbox)).toEqual([]);

    // The same change without the failure writes both.
    await change(false);
    expect(await audit()).toHaveLength(1);
    expect(await db.select().from(growthAutomationOutbox)).toHaveLength(1);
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
