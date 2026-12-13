"use server";

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { checkRateLimit } from "@nexora/api-kit";
import { checkEntitlement } from "@nexora/entitlements";
import { requireOrg } from "@nexora/auth/server";
import {
  db,
  growthCustomerPersonas,
  growthCustomerSegments,
  growthProductProfiles,
  growthSegmentProductFits,
  growthStrategyRecommendations,
} from "@nexora/database";
import { getProductBySlug } from "@nexora/registry";
import { generateStrategyCandidates } from "@nexora/growth-intelligence";
import { logEvent } from "@nexora/telemetry";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type FitRow = {
  id: string;
  segmentId: string;
  segmentName: string;
  productSlug: string;
  needAlignmentScore: number | null;
  capabilityCoverageScore: number | null;
  urgencyScore: number | null;
  budgetReadinessScore: number | null;
  buyingCommitteeFitScore: number | null;
  status: string;
  rationale: string;
  evidenceNotes: string;
};

function buildCandidates(fit: FitRow) {
  const confidence = fit.status === "validated" && fit.evidenceNotes.trim() ? "medium" : "low";
  const evidenceSnapshot = {
    fitAssessmentId: fit.id,
    fitStatus: fit.status,
    scores: {
      needAlignment: fit.needAlignmentScore,
      capabilityCoverage: fit.capabilityCoverageScore,
      urgency: fit.urgencyScore,
      budgetReadiness: fit.budgetReadinessScore,
      buyingCommitteeFit: fit.buyingCommitteeFitScore,
    },
    sourceRationale: fit.rationale,
    sourceEvidenceNotes: fit.evidenceNotes,
    generatedBy: "deterministic_rules_v1",
  };
  const candidates: Array<{
    category: string;
    title: string;
    recommendation: string;
    rationale: string;
  }> = [];

  if (
    fit.needAlignmentScore !== null &&
    fit.needAlignmentScore >= 4 &&
    fit.capabilityCoverageScore !== null &&
    fit.capabilityCoverageScore >= 3 &&
    fit.urgencyScore !== null &&
    fit.urgencyScore >= 3
  ) {
    candidates.push({
      category: "segment_priority",
      title: `Validate ${fit.segmentName} as a priority segment`,
      recommendation:
        "Design a small, measurable discovery or pilot experiment for this segment. Define the target outcome and stop conditions before launch.",
      rationale:
        "Need alignment, capability coverage and urgency meet the configured rule thresholds. This is a candidate for validation, not proof of demand.",
    });
  }

  if (
    fit.needAlignmentScore !== null &&
    fit.needAlignmentScore >= 3 &&
    fit.capabilityCoverageScore !== null &&
    fit.capabilityCoverageScore <= 2
  ) {
    candidates.push({
      category: "product_gap",
      title: `Investigate the capability gap for ${fit.segmentName}`,
      recommendation:
        "Compare the segment's documented jobs-to-be-done with current product capabilities. Record the smallest viable gap to validate before committing roadmap capacity.",
      rationale:
        "The segment need is rated at least 3/5 while capability coverage is at most 2/5. The gap requires product-owner review.",
    });
  }

  if (
    fit.urgencyScore === null ||
    fit.budgetReadinessScore === null ||
    fit.buyingCommitteeFitScore === null ||
    fit.status !== "validated"
  ) {
    candidates.push({
      category: "evidence_gap",
      title: `Collect missing evidence for ${fit.segmentName}`,
      recommendation:
        "Run targeted research to resolve unknown urgency, budget readiness, buying roles or unvalidated assumptions. Update the fit assessment only when source notes are available.",
      rationale:
        "At least one decision-relevant criterion is unknown or the source assessment remains a hypothesis. Unknown values are not treated as zero.",
    });
  }

  if (
    fit.needAlignmentScore !== null &&
    fit.needAlignmentScore >= 3 &&
    fit.buyingCommitteeFitScore !== null &&
    fit.buyingCommitteeFitScore <= 2
  ) {
    candidates.push({
      category: "positioning",
      title: `Clarify buying-committee positioning for ${fit.segmentName}`,
      recommendation:
        "Map the evaluator, technical approver and budget owner roles. Tailor value messages to their distinct concerns and validate them in interviews before campaign use.",
      rationale:
        "Need alignment is present, but the buying-committee fit is weak. Messaging and stakeholder assumptions need further validation.",
    });
  }

  return candidates.map((candidate) => ({
    ...candidate,
    confidence,
    evidenceSnapshot,
  }));
}

export async function listGrowthStrategyRecommendations() {
  const { orgId } = await requireOrg();
  const rows = await db
    .select({
      id: growthStrategyRecommendations.id,
      sourceFitId: growthStrategyRecommendations.sourceFitId,
      segmentId: growthStrategyRecommendations.segmentId,
      segmentName: growthCustomerSegments.name,
      productSlug: growthStrategyRecommendations.productSlug,
      category: growthStrategyRecommendations.category,
      title: growthStrategyRecommendations.title,
      recommendation: growthStrategyRecommendations.recommendation,
      rationale: growthStrategyRecommendations.rationale,
      evidenceSnapshot: growthStrategyRecommendations.evidenceSnapshot,
      confidence: growthStrategyRecommendations.confidence,
      status: growthStrategyRecommendations.status,
      decisionNote: growthStrategyRecommendations.decisionNote,
      updatedAt: growthStrategyRecommendations.updatedAt,
    })
    .from(growthStrategyRecommendations)
    .innerJoin(
      growthCustomerSegments,
      and(
        eq(growthCustomerSegments.id, growthStrategyRecommendations.segmentId),
        eq(growthCustomerSegments.orgId, orgId),
      ),
    )
    .where(eq(growthStrategyRecommendations.orgId, orgId))
    .orderBy(
      asc(growthStrategyRecommendations.status),
      desc(growthStrategyRecommendations.updatedAt),
    );

  return rows.map((row) => ({
    ...row,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function generateGrowthStrategyRecommendations(): Promise<void> {
  const { orgId, userId } = await requireOrg();
  const fits = await db
    .select({
      id: growthSegmentProductFits.id,
      segmentId: growthSegmentProductFits.segmentId,
      segmentName: growthCustomerSegments.name,
      productSlug: growthSegmentProductFits.productSlug,
      needAlignmentScore: growthSegmentProductFits.needAlignmentScore,
      capabilityCoverageScore: growthSegmentProductFits.capabilityCoverageScore,
      urgencyScore: growthSegmentProductFits.urgencyScore,
      budgetReadinessScore: growthSegmentProductFits.budgetReadinessScore,
      buyingCommitteeFitScore: growthSegmentProductFits.buyingCommitteeFitScore,
      status: growthSegmentProductFits.status,
      rationale: growthSegmentProductFits.rationale,
      evidenceNotes: growthSegmentProductFits.evidenceNotes,
    })
    .from(growthSegmentProductFits)
    .innerJoin(
      growthCustomerSegments,
      and(
        eq(growthCustomerSegments.id, growthSegmentProductFits.segmentId),
        eq(growthCustomerSegments.orgId, orgId),
      ),
    )
    .where(eq(growthSegmentProductFits.orgId, orgId));

  let generated = 0;
  for (const fit of fits) {
    if (!getProductBySlug(fit.productSlug)) continue;
    const candidates = buildCandidates(fit);
    const candidateCategories = new Set(candidates.map((candidate) => candidate.category));
    const existing = await db
      .select({
        id: growthStrategyRecommendations.id,
        category: growthStrategyRecommendations.category,
        status: growthStrategyRecommendations.status,
      })
      .from(growthStrategyRecommendations)
      .where(
        and(
          eq(growthStrategyRecommendations.orgId, orgId),
          eq(growthStrategyRecommendations.sourceFitId, fit.id),
        ),
      );

    for (const previous of existing) {
      if (previous.status === "draft" && !candidateCategories.has(previous.category)) {
        await db
          .update(growthStrategyRecommendations)
          .set({ status: "superseded", updatedBy: userId, updatedAt: new Date() })
          .where(
            and(
              eq(growthStrategyRecommendations.id, previous.id),
              eq(growthStrategyRecommendations.orgId, orgId),
            ),
          );
      } else if (previous.status === "superseded" && candidateCategories.has(previous.category)) {
        await db
          .update(growthStrategyRecommendations)
          .set({ status: "draft", updatedBy: userId, updatedAt: new Date() })
          .where(
            and(
              eq(growthStrategyRecommendations.id, previous.id),
              eq(growthStrategyRecommendations.orgId, orgId),
            ),
          );
      }
    }

    for (const candidate of candidates) {
      await db
        .insert(growthStrategyRecommendations)
        .values({
          orgId,
          sourceFitId: fit.id,
          segmentId: fit.segmentId,
          productSlug: fit.productSlug,
          ...candidate,
          status: "draft",
          createdBy: userId,
          updatedBy: userId,
        })
        .onConflictDoUpdate({
          target: [
            growthStrategyRecommendations.orgId,
            growthStrategyRecommendations.sourceFitId,
            growthStrategyRecommendations.category,
          ],
          setWhere: inArray(growthStrategyRecommendations.status, ["draft", "superseded"]),
          set: {
            title: candidate.title,
            recommendation: candidate.recommendation,
            rationale: candidate.rationale,
            evidenceSnapshot: candidate.evidenceSnapshot,
            confidence: candidate.confidence,
            updatedBy: userId,
            updatedAt: new Date(),
          },
        });
      generated += 1;
    }
  }

  await logEvent({
    orgId,
    actorId: userId,
    action: "console.growth.strategy_recommendations.generated",
    resourceType: "growth_strategy_recommendation",
    metadata: { fitAssessmentsReviewed: fits.length, recommendationsUpserted: generated },
  });
  revalidatePath("/growth/strategy");
}

export async function decideGrowthStrategyRecommendation(formData: FormData): Promise<void> {
  const { orgId, userId } = await requireOrg();
  const id = String(formData.get("recommendationId") ?? "").trim();
  const status = String(formData.get("status") ?? "").trim();
  const decisionNote = String(formData.get("decisionNote") ?? "").trim();

  if (!UUID_PATTERN.test(id)) throw new Error("Recommendation id is invalid");
  if (!["accepted", "rejected", "implemented"].includes(status)) {
    throw new Error("Unsupported recommendation decision");
  }
  if (decisionNote.length > 2_000) throw new Error("Decision note exceeds 2000 characters");

  const [updated] = await db
    .update(growthStrategyRecommendations)
    .set({ status, decisionNote, updatedBy: userId, updatedAt: new Date() })
    .where(
      and(eq(growthStrategyRecommendations.id, id), eq(growthStrategyRecommendations.orgId, orgId)),
    )
    .returning({ id: growthStrategyRecommendations.id });

  if (!updated) throw new Error("Recommendation not found in this organisation");

  await logEvent({
    orgId,
    actorId: userId,
    action: "console.growth.strategy_recommendation.decided",
    resourceType: "growth_strategy_recommendation",
    resourceId: updated.id,
    metadata: { status, hasDecisionNote: Boolean(decisionNote) },
  });
  revalidatePath("/growth/strategy");
  revalidatePath("/growth");
}

/**
 * G12 Strategy Agent: analyse at most eight organisation-owned fit records.
 * AI output is persisted only as a draft recommendation. Existing human
 * decisions are immutable to this generator.
 */
export async function generateAiGrowthStrategyRecommendations(): Promise<void> {
  const { orgId, userId } = await requireOrg();
  const entitlement = await checkEntitlement(orgId, "gateway.proxy");
  if (!entitlement.allowed) {
    throw new Error(entitlement.reason ?? "Your organisation is not entitled to use AI Gateway.");
  }

  const rate = await checkRateLimit(orgId, "growth-ai-strategy");
  if (rate.limited) {
    await logEvent({
      orgId,
      actorId: userId,
      action: "console.growth.strategy_agent.rate_limited",
      resourceType: "growth_strategy_agent",
      outcome: "failure",
      metadata: { resetAt: rate.resetAt },
    });
    throw new Error("Strategy Agent rate limit reached. Try again shortly.");
  }

  const fits = await db
    .select({
      fitId: growthSegmentProductFits.id,
      segmentId: growthSegmentProductFits.segmentId,
      segmentName: growthCustomerSegments.name,
      segmentDescription: growthCustomerSegments.description,
      industry: growthCustomerSegments.industry,
      companySize: growthCustomerSegments.companySize,
      market: growthCustomerSegments.market,
      buyingTriggers: growthCustomerSegments.buyingTriggers,
      productSlug: growthSegmentProductFits.productSlug,
      fitStatus: growthSegmentProductFits.status,
      needAlignment: growthSegmentProductFits.needAlignmentScore,
      capabilityCoverage: growthSegmentProductFits.capabilityCoverageScore,
      urgency: growthSegmentProductFits.urgencyScore,
      budgetReadiness: growthSegmentProductFits.budgetReadinessScore,
      buyingCommitteeFit: growthSegmentProductFits.buyingCommitteeFitScore,
      fitRationale: growthSegmentProductFits.rationale,
      fitEvidenceNotes: growthSegmentProductFits.evidenceNotes,
    })
    .from(growthSegmentProductFits)
    .innerJoin(
      growthCustomerSegments,
      and(
        eq(growthCustomerSegments.id, growthSegmentProductFits.segmentId),
        eq(growthCustomerSegments.orgId, orgId),
      ),
    )
    .where(eq(growthSegmentProductFits.orgId, orgId))
    .orderBy(desc(growthSegmentProductFits.updatedAt))
    .limit(8);

  if (fits.length === 0) {
    throw new Error(
      "Create at least one product–segment fit assessment before using the Strategy Agent.",
    );
  }

  const productSlugs = [...new Set(fits.map((fit) => fit.productSlug))];
  const segmentIds = [...new Set(fits.map((fit) => fit.segmentId))];
  const [profiles, personas] = await Promise.all([
    db
      .select({
        productSlug: growthProductProfiles.productSlug,
        idealCustomerProfile: growthProductProfiles.idealCustomerProfile,
        positioning: growthProductProfiles.positioning,
        valueProposition: growthProductProfiles.valueProposition,
        differentiators: growthProductProfiles.differentiators,
        targetRoles: growthProductProfiles.targetRoles,
        useCases: growthProductProfiles.useCases,
        approvedClaims: growthProductProfiles.approvedClaims,
      })
      .from(growthProductProfiles)
      .where(
        and(
          eq(growthProductProfiles.orgId, orgId),
          inArray(growthProductProfiles.productSlug, productSlugs),
        ),
      ),
    db
      .select({
        segmentId: growthCustomerPersonas.segmentId,
        productSlug: growthCustomerPersonas.productSlug,
        name: growthCustomerPersonas.name,
        role: growthCustomerPersonas.role,
        goals: growthCustomerPersonas.goals,
        painPoints: growthCustomerPersonas.painPoints,
        jobsToBeDone: growthCustomerPersonas.jobsToBeDone,
        objections: growthCustomerPersonas.objections,
        evidenceNotes: growthCustomerPersonas.evidenceNotes,
        confidence: growthCustomerPersonas.confidence,
        status: growthCustomerPersonas.status,
      })
      .from(growthCustomerPersonas)
      .where(
        and(
          eq(growthCustomerPersonas.orgId, orgId),
          inArray(growthCustomerPersonas.segmentId, segmentIds),
        ),
      )
      .limit(80),
  ]);

  const profileBySlug = new Map(profiles.map((profile) => [profile.productSlug, profile]));
  const personasBySegment = new Map<string, typeof personas>();
  for (const persona of personas) {
    const current = personasBySegment.get(persona.segmentId) ?? [];
    current.push(persona);
    personasBySegment.set(persona.segmentId, current);
  }

  const evidence = fits.map((fit) => ({
    fitId: fit.fitId,
    segmentId: fit.segmentId,
    segmentName: fit.segmentName,
    segmentDescription: fit.segmentDescription,
    industry: fit.industry,
    companySize: fit.companySize,
    market: fit.market,
    buyingTriggers: fit.buyingTriggers,
    productSlug: fit.productSlug,
    fitStatus: fit.fitStatus,
    scores: {
      needAlignment: fit.needAlignment,
      capabilityCoverage: fit.capabilityCoverage,
      urgency: fit.urgency,
      budgetReadiness: fit.budgetReadiness,
      buyingCommitteeFit: fit.buyingCommitteeFit,
    },
    fitRationale: fit.fitRationale,
    fitEvidenceNotes: fit.fitEvidenceNotes,
    productProfile: profileBySlug.get(fit.productSlug) ?? null,
    personas: (personasBySegment.get(fit.segmentId) ?? [])
      .filter((persona) => !persona.productSlug || persona.productSlug === fit.productSlug)
      .map((persona) => ({
        name: persona.name,
        role: persona.role,
        goals: persona.goals,
        painPoints: persona.painPoints,
        jobsToBeDone: persona.jobsToBeDone,
        objections: persona.objections,
        evidenceNotes: persona.evidenceNotes,
        confidence: persona.confidence,
        status: persona.status,
      })),
  }));

  const startedAt = Date.now();
  let result: Awaited<ReturnType<typeof generateStrategyCandidates>>;
  try {
    result = await generateStrategyCandidates(evidence);
    await logEvent({
      orgId,
      actorId: userId,
      action: "gateway.proxy.completed",
      resourceType: "chat_request",
      outcome: "success",
      metadata: {
        status: 200,
        latencyMs: Date.now() - startedAt,
        feature: "growth.strategy",
        model: result.model,
      },
    });
  } catch {
    await logEvent({
      orgId,
      actorId: userId,
      action: "gateway.proxy.completed",
      resourceType: "chat_request",
      outcome: "failure",
      metadata: {
        status: 502,
        latencyMs: Date.now() - startedAt,
        feature: "growth.strategy",
      },
    });
    await logEvent({
      orgId,
      actorId: userId,
      action: "console.growth.strategy_agent.failed",
      resourceType: "growth_strategy_agent",
      outcome: "failure",
      metadata: { fitAssessmentsReviewed: fits.length },
    });
    throw new Error(
      "Strategy Agent could not generate valid recommendations. Check AI Gateway configuration and try again.",
    );
  }

  const fitById = new Map(fits.map((fit) => [fit.fitId, fit]));
  let created = 0;
  let refreshed = 0;
  let preserved = 0;

  for (const candidate of result.candidates) {
    const fit = fitById.get(candidate.sourceFitId);
    if (!fit || !getProductBySlug(fit.productSlug)) continue;

    const sourceEvidence = evidence.find((item) => item.fitId === fit.fitId);
    if (!sourceEvidence) continue;
    const evidenceSnapshot = {
      agent: "strategy",
      agentVersion: "g12.1",
      model: result.model,
      generatedAt: result.generatedAt,
      source: {
        fitAssessmentId: fit.fitId,
        fitStatus: fit.fitStatus,
        scores: sourceEvidence.scores,
        rationale: fit.fitRationale,
        evidenceNotes: fit.fitEvidenceNotes,
      },
      productProfile: sourceEvidence.productProfile,
      personaEvidence: sourceEvidence.personas.map((persona) => ({
        name: persona.name,
        role: persona.role,
        confidence: persona.confidence,
        status: persona.status,
      })),
    };

    const outcome = await db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(hashtext(${orgId}), hashtext(${fit.fitId}))`,
      );
      const [existing] = await tx
        .select({
          id: growthStrategyRecommendations.id,
          status: growthStrategyRecommendations.status,
        })
        .from(growthStrategyRecommendations)
        .where(
          and(
            eq(growthStrategyRecommendations.orgId, orgId),
            eq(growthStrategyRecommendations.sourceFitId, fit.fitId),
            eq(growthStrategyRecommendations.category, candidate.category),
          ),
        )
        .limit(1);

      if (existing && existing.status !== "draft" && existing.status !== "superseded") {
        return "preserved" as const;
      }

      if (existing) {
        const [refreshedRow] = await tx
          .update(growthStrategyRecommendations)
          .set({
            title: candidate.title,
            recommendation: candidate.recommendation,
            rationale: candidate.rationale,
            evidenceSnapshot,
            confidence: candidate.confidence,
            status: "draft",
            updatedBy: userId,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(growthStrategyRecommendations.id, existing.id),
              eq(growthStrategyRecommendations.orgId, orgId),
              inArray(growthStrategyRecommendations.status, ["draft", "superseded"]),
            ),
          )
          .returning({ id: growthStrategyRecommendations.id });
        return refreshedRow ? ("refreshed" as const) : ("preserved" as const);
      }

      await tx.insert(growthStrategyRecommendations).values({
        orgId,
        sourceFitId: fit.fitId,
        segmentId: fit.segmentId,
        productSlug: fit.productSlug,
        category: candidate.category,
        title: candidate.title,
        recommendation: candidate.recommendation,
        rationale: candidate.rationale,
        evidenceSnapshot,
        confidence: candidate.confidence,
        status: "draft",
        createdBy: userId,
        updatedBy: userId,
      });
      return "created" as const;
    });

    if (outcome === "created") created += 1;
    else if (outcome === "refreshed") refreshed += 1;
    else preserved += 1;
  }

  await logEvent({
    orgId,
    actorId: userId,
    action: "console.growth.strategy_agent.completed",
    resourceType: "growth_strategy_agent",
    metadata: {
      fitAssessmentsReviewed: fits.length,
      candidatesReturned: result.candidates.length,
      recommendationsCreated: created,
      recommendationsRefreshed: refreshed,
      humanDecisionsPreserved: preserved,
      model: result.model,
    },
  });
  revalidatePath("/growth/strategy");
  revalidatePath("/growth");
}
