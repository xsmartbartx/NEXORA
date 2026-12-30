import { sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { purgeOrganizationData } from "@nexora/billing";
import {
  auditEvents,
  db,
  growthApprovals,
  growthAutomationOutbox,
  growthCampaigns,
  growthContentItems,
  growthContentVersions,
  growthLeads,
  growthLeadTouchpoints,
  growthSettings,
  growthWorkflowRuns,
} from "@nexora/database";

const session = vi.hoisted(() => ({ orgId: "", orgRole: null as string | null }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@nexora/auth/server", () => ({
  requireOrg: async () => ({ userId: "user_access", ...session }),
}));

import {
  approveGrowthApproval,
  createGrowthContentDraftFromForm,
  createGrowthContentRevisionFromForm,
  generateGrowthContentDraft,
  getGrowthAcquisitionQualityReport,
  getGrowthAnalytics,
  getGrowthAttributionReport,
  getGrowthLeadLifecycleReport,
  listGrowthCampaigns,
  listGrowthContentItems,
  listGrowthReviews,
  listPendingGrowthApprovals,
  rejectGrowthApproval,
  requestGrowthApprovalFromForm,
} from "./actions";
import { changeCampaignStatus, countCampaignResults, saveCampaign } from "./campaigns/actions";
import {
  archiveContent,
  planContent,
  recordContentPublished,
  restoreContent,
} from "./content/plan-actions";
import { getGrowthIntegrations, retryGrowthEvent, sendTestEvent } from "./integrations/actions";
import {
  deleteGrowthLead,
  listGrowthLeads,
  recordGrowthLeadTouchpoint,
  saveGrowthLead,
  updateGrowthLeadStage,
} from "./leads/actions";
import { getReportAutomation, saveReportAutomation } from "./reports/automation-actions";

/**
 * Who may do what in Growth, through the actions the pages really call: only the session is made
 * up. Runs against a migrated Postgres in CI (see lib/growth/worker.db.test.ts).
 */
const A = "org_access_a";
const B = "org_access_b";
const NOW = new Date("2026-12-23T09:00:00Z");

const as = <T>(orgId: string, orgRole: string | null, run: () => Promise<T>) => {
  Object.assign(session, { orgId, orgRole });
  return run();
};
const asAdmin = <T>(orgId: string, run: () => Promise<T>) => as(orgId, "org:admin", run);

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

async function addContent(orgId: string, status: string, approval: string | null) {
  const [item] = await db
    .insert(growthContentItems)
    .values({
      orgId,
      title: `${status} item of ${orgId}`,
      contentType: "article",
      channel: "website",
      status,
      createdBy: "user_seed",
    })
    .returning();
  const [version] = await db
    .insert(growthContentVersions)
    .values({
      orgId,
      contentItemId: item!.id,
      version: 1,
      body: `Text of ${orgId}`,
      createdBy: "user_seed",
    })
    .returning();
  if (!approval) return { itemId: item!.id, versionId: version!.id, approvalId: "" };
  const [row] = await db
    .insert(growthApprovals)
    .values({
      orgId,
      contentVersionId: version!.id,
      status: approval,
      requestedBy: "user_seed",
      reviewedAt: approval === "pending" ? null : NOW,
    })
    .returning();
  return { itemId: item!.id, versionId: version!.id, approvalId: row!.id };
}

/** One of everything the actions can touch. Both organisations use the same names and labels. */
async function seed(orgId: string) {
  const [campaign] = await db
    .insert(growthCampaigns)
    .values({
      orgId,
      name: `Launch of ${orgId}`,
      objective: "Demos",
      ownerId: "user_seed",
      utmCampaign: "launch",
    })
    .returning();
  const lead = { orgId, email: "jane@example.com", utmCampaign: "launch", createdBy: "user_seed" };
  const [stored] = await db
    .insert(growthLeads)
    .values({ ...lead, name: `Lead of ${orgId}` })
    .returning();
  await db.insert(growthLeadTouchpoints).values({ orgId, leadId: stored!.id, source: "referral" });
  const failed = {
    orgId,
    status: "dead_letter",
    attemptCount: 5,
    errorCode: "http_500",
    triggerType: "manual",
    idempotencyKey: `access:${orgId}`,
  };
  const [run] = await db
    .insert(growthWorkflowRuns)
    .values({ ...failed, workflowKey: "growth.lead.created" })
    .returning();
  const [outbox] = await db
    .insert(growthAutomationOutbox)
    .values({
      ...failed,
      event: "campaign.created",
      resourceType: "growth_campaign",
      resourceId: campaign!.id,
      actorId: "user_seed",
    })
    .returning();
  await db.insert(auditEvents).values({
    orgId,
    actorId: "user_seed",
    action: "console.growth.content.ai_draft_generated",
  });
  // Not a schedule: the worker's own tests, running at the same time, would carry it out.
  await db
    .insert(growthSettings)
    .values({ orgId, reportRetentionDays: orgId === A ? 90 : 365, updatedBy: "user_seed" });
  return {
    campaignId: campaign!.id,
    leadId: stored!.id,
    runId: run!.id,
    outboxId: outbox!.id,
    draft: await addContent(orgId, "draft", null),
    inReview: await addContent(orgId, "in_review", "pending"),
    approved: await addContent(orgId, "approved", "approved"),
    archived: await addContent(orgId, "archived", null),
  };
}
type Ids = Awaited<ReturnType<typeof seed>>;

const TABLES = [
  "growth_campaigns",
  "growth_leads",
  "growth_lead_touchpoints",
  "growth_content_items",
  "growth_content_versions",
  "growth_approvals",
  "growth_workflow_runs",
  "growth_automation_outbox",
  "growth_report_schedules",
  "growth_settings",
  "audit_events",
] as const;
type Stored = Record<(typeof TABLES)[number], Record<string, unknown>[]>;

/** Everything an organisation has: a refused action must leave all of it as it was. */
async function stored(orgId: string): Promise<Stored> {
  const tables = await Promise.all(
    TABLES.map(async (table) => {
      const rows = await db.execute<{ row: Record<string, unknown> }>(
        sql`select to_jsonb(t) as row from ${sql.identifier(table)} t where org_id = ${orgId}
            order by to_jsonb(t)::text`,
      );
      return [table, [...rows].map(({ row }) => row)];
    }),
  );
  return Object.fromEntries(tables) as Stored;
}

async function clean() {
  for (const orgId of [A, B]) await purgeOrganizationData(orgId);
}

describe.skipIf(!process.env.GROWTH_TEST_DATABASE)("Access to Growth on Postgres", () => {
  beforeEach(async () => {
    vi.stubEnv("GROWTH_WEBHOOK_URL", "https://n8n.example.com/webhook/growth");
    vi.stubEnv("GROWTH_WEBHOOK_TOKEN", "token");
    // Events are queued for A only, so anything A does by mistake would leave one.
    vi.stubEnv("GROWTH_WEBHOOK_ORG_ID", A);
    await clean();
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await clean();
  });

  describe("only for admins", () => {
    const retry = (id: string) => retryGrowthEvent(form({ eventId: id }));
    const cases: [string, (ids: Ids) => Promise<void>, (now: Stored) => unknown, unknown][] = [
      [
        "send a test event",
        () => sendTestEvent(),
        (now) =>
          now.growth_workflow_runs
            .filter((run) => run.workflow_key === "growth.test")
            .map((run) => run.status),
        ["queued"],
      ],
      [
        "send a lead event again",
        (ids) => retry(ids.runId),
        (now) => now.growth_workflow_runs.map((run) => [run.status, run.attempt_count]),
        [["queued", 0]],
      ],
      [
        "send a campaign event again",
        (ids) => retry(ids.outboxId),
        (now) => now.growth_automation_outbox.map((run) => [run.status, run.attempt_count]),
        [["queued", 0]],
      ],
      [
        "delete a lead",
        (ids) => deleteGrowthLead(form({ leadId: ids.leadId })),
        (now) => [now.growth_leads.length, now.growth_lead_touchpoints.length],
        [0, 0],
      ],
      [
        "change the automatic reports",
        () => saveReportAutomation(form({ monthly: "on", retentionDays: "" })),
        (now) =>
          now.growth_report_schedules
            .filter((schedule) => schedule.enabled)
            .map((schedule) => schedule.report_type),
        ["monthly_growth"],
      ],
    ];

    it.each(cases)("%s", async (_name, run, outcome, expected) => {
      const ids = await seed(A);
      const before = await stored(A);
      for (const role of ["org:member", null]) {
        await expect(as(A, role, () => run(ids))).rejects.toThrow("Only organisation admins");
        expect(await stored(A)).toEqual(before);
      }
      expect(outcome(before)).not.toEqual(expected);
      await asAdmin(A, () => run(ids));
      expect(outcome(await stored(A))).toEqual(expected);
    });

    it("tells the pages to offer them to admins only", async () => {
      const offered = async () => [
        (await getGrowthIntegrations()).canManage,
        (await listGrowthLeads({ search: "", stage: null })).canDelete,
        (await getReportAutomation()).canManage,
      ];
      expect(await as(A, "org:member", offered)).toEqual([false, false, false]);
      expect(await asAdmin(A, offered)).toEqual([true, true, true]);
    });
  });

  describe("another organisation's records", () => {
    const reads: [string, () => Promise<unknown>][] = [
      ["campaigns", listGrowthCampaigns],
      [
        "campaign results",
        async () => {
          const { leads, content } = await countCampaignResults();
          return [[...leads], [...content]];
        },
      ],
      ["leads", () => listGrowthLeads({ search: "", stage: null })],
      ["leads found by a search", () => listGrowthLeads({ search: "jane", stage: "new" })],
      ["content", listGrowthContentItems],
      ["approvals to review", listPendingGrowthApprovals],
      ["past reviews", listGrowthReviews],
      ["totals", async () => ({ ...(await getGrowthAnalytics()), periodStart: null })],
      ["lead sources", getGrowthAttributionReport],
      ["lead stages", getGrowthLeadLifecycleReport],
      ["lead data quality", getGrowthAcquisitionQualityReport],
      ["events", async () => (await getGrowthIntegrations()).events],
      ["automatic reports", getReportAutomation],
    ];

    /** The rows as they are, in one fixed order: which one Postgres picks is not the question. */
    const unordered = (value: unknown): unknown =>
      JSON.parse(JSON.stringify(value), (_key, part: unknown) =>
        Array.isArray(part) ? part.map((item) => JSON.stringify(item)).sort() : part,
      );

    it.each(reads)("are not in the list: %s", async (_name, read) => {
      const readAs = async (orgId: string) => unordered(await asAdmin(orgId, read));
      await seed(A);
      const own = await readAs(A);
      const empty = await readAs(B);
      await seed(B);
      expect(await readAs(A)).toEqual(own);
      // The read does return such records, to the organisation they belong to.
      expect(await readAs(B)).not.toEqual(empty);
    });

    const lead = (fields: Record<string, string>) =>
      saveGrowthLead(
        { error: null, saves: 0 },
        form({ email: "eve@example.com", consentStatus: "unknown", ...fields }),
      );
    const campaign = (campaignId: string) =>
      saveCampaign(
        { error: null, saves: 0 },
        form({ campaignId, name: "Taken over", objective: "None", currency: "EUR" }),
      );
    const draft = (campaignId: string) =>
      form({
        campaignId,
        title: "Draft",
        body: "Text",
        brief: "Brief",
        contentType: "article",
        channel: "website",
      });

    const writes: [string, (ids: Ids) => Promise<unknown>][] = [
      ["edit a campaign", (ids) => campaign(ids.campaignId)],
      [
        "change a campaign's status",
        (ids) =>
          changeCampaignStatus(form({ campaignId: ids.campaignId, from: "draft", to: "planned" })),
      ],
      ["edit a lead", (ids) => lead({ leadId: ids.leadId })],
      ["add a lead to a campaign", (ids) => lead({ campaignId: ids.campaignId })],
      [
        "change a lead's stage",
        (ids) => updateGrowthLeadStage(form({ leadId: ids.leadId, stage: "customer" })),
      ],
      [
        "record a contact with a lead",
        (ids) =>
          recordGrowthLeadTouchpoint(form({ leadId: ids.leadId, touchpointType: "demo_request" })),
      ],
      ["delete a lead", (ids) => deleteGrowthLead(form({ leadId: ids.leadId }))],
      [
        "add content to a campaign",
        (ids) => createGrowthContentDraftFromForm(draft(ids.campaignId)),
      ],
      [
        "revise content",
        (ids) =>
          createGrowthContentRevisionFromForm(
            form({ contentItemId: ids.draft.itemId, body: "Rewritten" }),
          ),
      ],
      [
        "plan content",
        (ids) => planContent(form({ contentItemId: ids.draft.itemId, plannedFor: "2027-01-15" })),
      ],
      [
        "record content as published",
        (ids) => recordContentPublished(form({ contentItemId: ids.approved.itemId })),
      ],
      ["archive content", (ids) => archiveContent(form({ contentItemId: ids.draft.itemId }))],
      ["restore content", (ids) => restoreContent(form({ contentItemId: ids.archived.itemId }))],
      [
        "ask for an approval",
        (ids) => requestGrowthApprovalFromForm(form({ contentVersionId: ids.draft.versionId })),
      ],
      ["approve", (ids) => approveGrowthApproval(form({ approvalId: ids.inReview.approvalId }))],
      ["reject", (ids) => rejectGrowthApproval(form({ approvalId: ids.inReview.approvalId }))],
      ["send a lead event again", (ids) => retryGrowthEvent(form({ eventId: ids.runId }))],
      ["send a campaign event again", (ids) => retryGrowthEvent(form({ eventId: ids.outboxId }))],
    ];

    it.each(writes)("stay as they are: %s", async (_name, write) => {
      await seed(A);
      const ids = await seed(B);
      const before = { a: await stored(A), b: await stored(B) };
      // Some actions throw and others report nothing. What counts is that no row changes.
      await asAdmin(A, () => write(ids)).catch(() => undefined);
      expect({ a: await stored(A), b: await stored(B) }).toEqual(before);
      // The same call does work for the organisation they belong to.
      await asAdmin(B, () => write(ids));
      expect(await stored(B)).not.toEqual(before.b);
      expect(await stored(A)).toEqual(before.a);
    });

    it("are not given to the AI: a campaign", async () => {
      const { campaignId } = await seed(B);
      await expect(asAdmin(A, () => generateGrowthContentDraft(draft(campaignId)))).rejects.toThrow(
        "Campaign not found in this organisation",
      );
    });
  });
});
