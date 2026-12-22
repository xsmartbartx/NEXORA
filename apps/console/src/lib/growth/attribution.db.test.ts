import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db, growthLeads, growthLeadTouchpoints } from "@nexora/database";
import { purgeOrganizationData } from "@nexora/billing";
import { leadAttribution } from "./attribution";

const ORG = "org_attribution_test";
const OTHER = "org_attribution_other";

async function clean() {
  await purgeOrganizationData(ORG);
  await purgeOrganizationData(OTHER);
}

/** Adds a lead with one contact a day; a contact is a source, or null when it is not known. */
async function addLead(orgId: string, email: string, sources: (string | null)[]) {
  const [lead] = await db
    .insert(growthLeads)
    .values({ orgId, email, createdBy: "user_a" })
    .returning();
  await db.insert(growthLeadTouchpoints).values(
    sources.map((source, day) => ({
      orgId,
      leadId: lead!.id,
      source,
      utmMedium: "social",
      occurredAt: new Date(Date.UTC(2026, 11, day + 1)),
    })),
  );
}

/** Needs a migrated Postgres, like `worker.db.test.ts`. */
describe.skipIf(!process.env.GROWTH_TEST_DATABASE)("leadAttribution on Postgres", () => {
  beforeEach(clean);
  afterAll(clean);

  it("is empty without contacts", async () => {
    expect(await leadAttribution(ORG)).toEqual({ firstTouch: [], lastTouch: [] });
  });

  it("counts each lead once by its first and once by its last contact", async () => {
    await addLead(ORG, "a@acme.com", ["linkedin", "newsletter"]);
    await addLead(ORG, "b@acme.com", ["linkedin", null]);
    await addLead(ORG, "c@acme.com", ["linkedin"]);
    await addLead(OTHER, "d@acme.com", ["linkedin"]);

    expect(await leadAttribution(ORG)).toEqual({
      firstTouch: [{ source: "linkedin", medium: "social", leads: 3 }],
      lastTouch: [
        { source: "linkedin", medium: "social", leads: 1 },
        { source: "newsletter", medium: "social", leads: 1 },
        { source: "unknown", medium: "social", leads: 1 },
      ],
    });
  });
});
