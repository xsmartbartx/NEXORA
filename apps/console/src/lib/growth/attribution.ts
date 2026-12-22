import { count, desc, eq, sql } from "drizzle-orm";
import { db, growthLeadTouchpoints as touchpoints } from "@nexora/database";

/** Leads by the source and medium of their first and of their last recorded contact. */
export async function leadAttribution(orgId: string) {
  // The aliases are needed: the outer queries refer to these columns by name.
  const ranked = db
    .select({
      source:
        sql<string>`coalesce(nullif(${touchpoints.source}, ''), nullif(${touchpoints.utmSource}, ''), 'unknown')`.as(
          "lead_source",
        ),
      medium:
        sql<string>`coalesce(nullif(${touchpoints.medium}, ''), nullif(${touchpoints.utmMedium}, ''), 'unknown')`.as(
          "lead_medium",
        ),
      fromFirst:
        sql<number>`row_number() over (partition by ${touchpoints.leadId} order by ${touchpoints.occurredAt}, ${touchpoints.id})`.as(
          "from_first",
        ),
      fromLast:
        sql<number>`row_number() over (partition by ${touchpoints.leadId} order by ${touchpoints.occurredAt} desc, ${touchpoints.id} desc)`.as(
          "from_last",
        ),
    })
    .from(touchpoints)
    .where(eq(touchpoints.orgId, orgId))
    .as("ranked");

  const leadsBy = (rank: typeof ranked.fromFirst | typeof ranked.fromLast) =>
    db
      .select({ source: ranked.source, medium: ranked.medium, leads: count() })
      .from(ranked)
      .where(eq(rank, 1))
      .groupBy(ranked.source, ranked.medium)
      .orderBy(desc(count()), ranked.source, ranked.medium);

  const [firstTouch, lastTouch] = await Promise.all([
    leadsBy(ranked.fromFirst),
    leadsBy(ranked.fromLast),
  ]);
  return { firstTouch, lastTouch };
}
