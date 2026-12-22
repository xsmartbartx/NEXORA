"use server";

import { and, asc, desc, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireOrg } from "@nexora/auth/server";
import {
  db,
  growthCustomerSegments,
  growthExperiments,
  growthStrategyRecommendations,
} from "@nexora/database";
import { getProductBySlug } from "@nexora/registry";
import { logEvent } from "@nexora/telemetry";
import { FormProblem, formProblem } from "@/lib/growth/form-problem";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EXPERIMENT_TYPES = [
  "discovery",
  "landing_page",
  "messaging",
  "content",
  "channel",
  "onboarding",
  "pricing_research",
  "other",
] as const;

function textField(
  formData: FormData,
  key: string,
  label: string,
  max: number,
  required = false,
): string {
  const value = String(formData.get(key) ?? "").trim();
  if (required && !value) throw new FormProblem(`${label} is required`);
  if (value.length > max) throw new FormProblem(`${label} exceeds ${max} characters`);
  return value;
}

function optionalInteger(
  formData: FormData,
  key: string,
  label: string,
  allowed?: number[],
): number | null {
  const raw = String(formData.get(key) ?? "").trim();
  if (!raw) return null;
  if (!/^\d+$/.test(raw)) throw new FormProblem(`${label} must be a whole number`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value))
    throw new FormProblem(`${label} is outside the supported range`);
  if (allowed && !allowed.includes(value)) {
    throw new FormProblem(`${label} must be one of: ${allowed.join(", ")}`);
  }
  return value;
}

function metricValue(formData: FormData, key: string, label: string): string | null {
  const raw = String(formData.get(key) ?? "").trim();
  if (!raw) return null;
  if (!/^-?\d{1,10}(\.\d{1,4})?$/.test(raw)) {
    throw new FormProblem(`${label} must be a number with up to four decimal places`);
  }
  return raw;
}

function dateValue(formData: FormData, key: string, label: string): Date | null {
  const raw = String(formData.get(key) ?? "").trim();
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) throw new FormProblem(`${label} is invalid`);
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) {
    throw new FormProblem(`${label} is invalid`);
  }
  return date;
}

export async function listGrowthExperiments() {
  const { orgId } = await requireOrg();
  const rows = await db
    .select({
      id: growthExperiments.id,
      sourceRecommendationId: growthExperiments.sourceRecommendationId,
      segmentId: growthExperiments.segmentId,
      segmentName: growthCustomerSegments.name,
      productSlug: growthExperiments.productSlug,
      name: growthExperiments.name,
      hypothesis: growthExperiments.hypothesis,
      experimentType: growthExperiments.experimentType,
      primaryMetric: growthExperiments.primaryMetric,
      baselineValue: growthExperiments.baselineValue,
      targetValue: growthExperiments.targetValue,
      guardrailMetrics: growthExperiments.guardrailMetrics,
      minimumDetectableEffectPct: growthExperiments.minimumDetectableEffectPct,
      confidenceLevel: growthExperiments.confidenceLevel,
      statisticalPower: growthExperiments.statisticalPower,
      sampleSizeTarget: growthExperiments.sampleSizeTarget,
      successCriteria: growthExperiments.successCriteria,
      stopCriteria: growthExperiments.stopCriteria,
      ownerId: growthExperiments.ownerId,
      startsAt: growthExperiments.startsAt,
      endsAt: growthExperiments.endsAt,
      budgetCents: growthExperiments.budgetCents,
      currency: growthExperiments.currency,
      status: growthExperiments.status,
      outcomeSummary: growthExperiments.outcomeSummary,
      decisionNote: growthExperiments.decisionNote,
      updatedAt: growthExperiments.updatedAt,
    })
    .from(growthExperiments)
    .innerJoin(
      growthCustomerSegments,
      and(
        eq(growthCustomerSegments.id, growthExperiments.segmentId),
        eq(growthCustomerSegments.orgId, orgId),
      ),
    )
    .where(eq(growthExperiments.orgId, orgId))
    .orderBy(asc(growthExperiments.status), desc(growthExperiments.updatedAt));

  return rows.map((row) => ({
    ...row,
    startsAt: row.startsAt?.toISOString().slice(0, 10) ?? null,
    endsAt: row.endsAt?.toISOString().slice(0, 10) ?? null,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function listGrowthExperimentOptions() {
  const { orgId } = await requireOrg();
  const [segments, recommendations] = await Promise.all([
    db
      .select({ id: growthCustomerSegments.id, name: growthCustomerSegments.name })
      .from(growthCustomerSegments)
      .where(eq(growthCustomerSegments.orgId, orgId))
      .orderBy(asc(growthCustomerSegments.name)),
    db
      .select({
        id: growthStrategyRecommendations.id,
        title: growthStrategyRecommendations.title,
        segmentId: growthStrategyRecommendations.segmentId,
        productSlug: growthStrategyRecommendations.productSlug,
        status: growthStrategyRecommendations.status,
      })
      .from(growthStrategyRecommendations)
      .where(
        and(
          eq(growthStrategyRecommendations.orgId, orgId),
          eq(growthStrategyRecommendations.status, "accepted"),
        ),
      )
      .orderBy(desc(growthStrategyRecommendations.updatedAt)),
  ]);
  return { segments, recommendations };
}

export async function createGrowthExperiment(formData: FormData): Promise<string | null> {
  return formProblem(() => createExperiment(formData));
}

async function createExperiment(formData: FormData): Promise<void> {
  const { orgId, userId } = await requireOrg();
  const name = textField(formData, "name", "Experiment name", 180, true);
  const hypothesis = textField(formData, "hypothesis", "Hypothesis", 2_000, true);
  const experimentType = textField(formData, "experimentType", "Experiment type", 32, true);
  if (!EXPERIMENT_TYPES.includes(experimentType as (typeof EXPERIMENT_TYPES)[number])) {
    throw new FormProblem("Unsupported experiment type");
  }

  const segmentId = textField(formData, "segmentId", "Customer segment", 36, true);
  if (!UUID_PATTERN.test(segmentId)) throw new FormProblem("Customer segment id is invalid");
  const [segment] = await db
    .select({ id: growthCustomerSegments.id })
    .from(growthCustomerSegments)
    .where(and(eq(growthCustomerSegments.id, segmentId), eq(growthCustomerSegments.orgId, orgId)))
    .limit(1);
  if (!segment) throw new FormProblem("Customer segment not found in this organisation");

  const productSlug = textField(formData, "productSlug", "Product", 120, true);
  if (!getProductBySlug(productSlug))
    throw new FormProblem("Product does not exist in Product Registry");

  const sourceRecommendationId = textField(
    formData,
    "sourceRecommendationId",
    "Source recommendation",
    36,
  );
  if (sourceRecommendationId && !UUID_PATTERN.test(sourceRecommendationId)) {
    throw new FormProblem("Source recommendation id is invalid");
  }
  if (sourceRecommendationId) {
    const [source] = await db
      .select({
        id: growthStrategyRecommendations.id,
        segmentId: growthStrategyRecommendations.segmentId,
        productSlug: growthStrategyRecommendations.productSlug,
        status: growthStrategyRecommendations.status,
      })
      .from(growthStrategyRecommendations)
      .where(
        and(
          eq(growthStrategyRecommendations.id, sourceRecommendationId),
          eq(growthStrategyRecommendations.orgId, orgId),
        ),
      )
      .limit(1);
    if (!source || source.status !== "accepted") {
      throw new FormProblem("Only an accepted recommendation from this organisation can be linked");
    }
    if (source.segmentId !== segmentId || source.productSlug !== productSlug) {
      throw new FormProblem("Experiment segment and product must match the source recommendation");
    }
  }

  const primaryMetric = textField(formData, "primaryMetric", "Primary metric", 160, true);
  const baselineValue = metricValue(formData, "baselineValue", "Baseline value");
  const targetValue = metricValue(formData, "targetValue", "Target value");
  const minimumDetectableEffectPct = optionalInteger(
    formData,
    "minimumDetectableEffectPct",
    "Minimum detectable effect",
  );
  const confidenceLevel =
    optionalInteger(formData, "confidenceLevel", "Confidence level", [90, 95, 99]) ?? 95;
  const statisticalPower =
    optionalInteger(formData, "statisticalPower", "Statistical power", [80, 90]) ?? 80;
  const sampleSizeTarget = optionalInteger(formData, "sampleSizeTarget", "Target sample size");
  if (
    minimumDetectableEffectPct !== null &&
    (minimumDetectableEffectPct < 1 || minimumDetectableEffectPct > 100)
  ) {
    throw new FormProblem("Minimum detectable effect must be between 1 and 100 percent");
  }
  if (minimumDetectableEffectPct !== null && baselineValue === null) {
    throw new FormProblem(
      "A baseline value is required when specifying a minimum detectable effect",
    );
  }
  if (
    sampleSizeTarget !== null &&
    (sampleSizeTarget < 1 || baselineValue === null || minimumDetectableEffectPct === null)
  ) {
    throw new FormProblem(
      "Sample size requires a baseline and a minimum detectable effect; do not guess it",
    );
  }

  const guardrailMetrics = textField(formData, "guardrailMetrics", "Guardrail metrics", 2_000)
    .split("\n")
    .map((item) => item.trim())
    .filter(Boolean);
  if (guardrailMetrics.length > 20 || guardrailMetrics.some((item) => item.length > 120)) {
    throw new FormProblem("Provide up to 20 guardrail metrics, each no longer than 120 characters");
  }

  const successCriteria = textField(formData, "successCriteria", "Success criteria", 2_000, true);
  const stopCriteria = textField(formData, "stopCriteria", "Stop criteria", 2_000, true);
  const ownerId = textField(formData, "ownerId", "Experiment owner", 120) || userId;
  const startsAt = dateValue(formData, "startsAt", "Start date");
  const endsAt = dateValue(formData, "endsAt", "End date");
  if (startsAt && endsAt && endsAt < startsAt)
    throw new FormProblem("End date cannot be before start date");

  const budgetRaw = String(formData.get("budget") ?? "").trim();
  let budgetCents: number | null = null;
  if (budgetRaw) {
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(budgetRaw))
      throw new FormProblem("Budget must be a non-negative amount");
    budgetCents = Math.round(Number(budgetRaw) * 100);
    if (!Number.isSafeInteger(budgetCents))
      throw new FormProblem("Budget is outside the supported range");
  }
  const currency = textField(formData, "currency", "Currency", 3) || "USD";
  if (!/^[A-Z]{3}$/.test(currency))
    throw new FormProblem("Currency must be a three-letter uppercase code");

  const [saved] = await db
    .insert(growthExperiments)
    .values({
      orgId,
      sourceRecommendationId: sourceRecommendationId || null,
      segmentId,
      productSlug,
      name,
      hypothesis,
      experimentType,
      primaryMetric,
      baselineValue,
      targetValue,
      guardrailMetrics,
      minimumDetectableEffectPct,
      confidenceLevel,
      statisticalPower,
      sampleSizeTarget,
      successCriteria,
      stopCriteria,
      ownerId,
      startsAt,
      endsAt,
      budgetCents,
      currency,
      status: "draft",
      createdBy: userId,
      updatedBy: userId,
    })
    .returning({ id: growthExperiments.id });
  if (!saved) throw new Error("Experiment could not be created");

  await logEvent({
    orgId,
    actorId: userId,
    action: "console.growth.experiment.created",
    resourceType: "growth_experiment",
    resourceId: saved.id,
    metadata: {
      experimentType,
      hasSourceRecommendation: Boolean(sourceRecommendationId),
      hasSampleSizeAssumptions: baselineValue !== null && minimumDetectableEffectPct !== null,
      sampleSizeSupplied: sampleSizeTarget !== null,
    },
  });
  revalidatePath("/growth/experiments");
  revalidatePath("/growth");
}

const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  draft: ["proposed", "cancelled"],
  proposed: ["draft", "approved", "cancelled"],
  approved: ["running", "cancelled"],
  running: ["paused", "completed", "cancelled"],
  paused: ["running", "completed", "cancelled"],
  completed: [],
  cancelled: [],
};

export async function updateGrowthExperimentStatus(formData: FormData): Promise<string | null> {
  return formProblem(() => updateExperimentStatus(formData));
}

async function updateExperimentStatus(formData: FormData): Promise<void> {
  const { orgId, userId } = await requireOrg();
  const id = textField(formData, "experimentId", "Experiment", 36, true);
  const nextStatus = textField(formData, "status", "Status", 20, true);
  const outcomeSummary = textField(formData, "outcomeSummary", "Outcome summary", 4_000);
  const decisionNote = textField(formData, "decisionNote", "Decision note", 2_000);
  if (!UUID_PATTERN.test(id)) throw new FormProblem("Experiment id is invalid");
  if (!Object.hasOwn(ALLOWED_TRANSITIONS, nextStatus))
    throw new FormProblem("Unsupported experiment status");

  const [current] = await db
    .select({ id: growthExperiments.id, status: growthExperiments.status })
    .from(growthExperiments)
    .where(and(eq(growthExperiments.id, id), eq(growthExperiments.orgId, orgId)))
    .limit(1);
  if (!current) throw new FormProblem("Experiment not found in this organisation");
  if (!ALLOWED_TRANSITIONS[current.status]?.includes(nextStatus)) {
    throw new FormProblem(`Cannot move experiment from ${current.status} to ${nextStatus}`);
  }
  if (nextStatus === "approved" && !decisionNote) {
    throw new FormProblem("An approval decision note is required");
  }
  if (nextStatus === "completed" && !outcomeSummary) {
    throw new FormProblem("An outcome summary is required to complete an experiment");
  }

  const [updated] = await db
    .update(growthExperiments)
    .set({
      status: nextStatus,
      outcomeSummary,
      decisionNote,
      updatedBy: userId,
      updatedAt: new Date(),
    })
    .where(and(eq(growthExperiments.id, id), eq(growthExperiments.orgId, orgId)))
    .returning({ id: growthExperiments.id });
  if (!updated) throw new Error("Experiment status could not be updated");

  await logEvent({
    orgId,
    actorId: userId,
    action: "console.growth.experiment.status_changed",
    resourceType: "growth_experiment",
    resourceId: updated.id,
    metadata: { from: current.status, to: nextStatus, hasOutcomeSummary: Boolean(outcomeSummary) },
  });
  revalidatePath("/growth/experiments");
  revalidatePath("/growth");
}
