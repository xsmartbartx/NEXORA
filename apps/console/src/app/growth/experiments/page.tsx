import type { Metadata } from "next";
import Link from "next/link";
import { getAllProducts } from "@nexora/registry";
import {
  createGrowthExperiment,
  listGrowthExperimentOptions,
  listGrowthExperiments,
  updateGrowthExperimentStatus,
} from "./actions";

export const metadata: Metadata = {
  title: "Growth Experimentation Engine",
};

const statusLabels: Record<string, string> = {
  draft: "Draft",
  proposed: "Proposed",
  approved: "Approved",
  running: "In progress",
  paused: "Paused",
  completed: "Completed",
  cancelled: "Cancelled",
};

const typeLabels: Record<string, string> = {
  discovery: "Customer discovery",
  landing_page: "Landing page",
  messaging: "Messaging",
  content: "Content",
  channel: "Channel",
  onboarding: "Onboarding",
  pricing_research: "Pricing research",
  other: "Other",
};

function formatBudget(cents: number | null, currency: string): string {
  if (cents === null) return "Not set";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

function availableActions(status: string): Array<{ value: string; label: string }> {
  const actions: Record<string, Array<{ value: string; label: string }>> = {
    draft: [
      { value: "proposed", label: "Submit for approval" },
      { value: "cancelled", label: "Cancel" },
    ],
    proposed: [
      { value: "approved", label: "Approve brief" },
      { value: "draft", label: "Return to draft" },
      { value: "cancelled", label: "Cancel" },
    ],
    approved: [
      { value: "running", label: "Record start" },
      { value: "cancelled", label: "Cancel" },
    ],
    running: [
      { value: "paused", label: "Pause" },
      { value: "completed", label: "Complete" },
      { value: "cancelled", label: "Cancel" },
    ],
    paused: [
      { value: "running", label: "Resume" },
      { value: "completed", label: "Complete" },
      { value: "cancelled", label: "Cancel" },
    ],
  };
  return actions[status] ?? [];
}

export default async function GrowthExperimentsPage() {
  const [experiments, options] = await Promise.all([
    listGrowthExperiments(),
    listGrowthExperimentOptions(),
  ]);
  const products = getAllProducts();
  const productNames = new Map(products.map((product) => [product.slug, product.name]));
  const pendingApproval = experiments.filter((item) => item.status === "proposed").length;
  const activeCount = experiments.filter((item) =>
    ["approved", "running", "paused"].includes(item.status),
  ).length;

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-10">
      <Link href="/growth" className="text-sm font-medium text-link hover:underline">
        Growth Engine
      </Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Growth Experimentation Engine</h1>
          <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
            Turn accepted strategy recommendations into measurable experiment briefs with explicit
            owners, budgets, assumptions, success criteria and stop conditions.
          </p>
        </div>
        <span className="rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground">
          {experiments.length} experiment briefs
        </span>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <section className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Awaiting approval</p>
          <p className="mt-2 text-2xl font-semibold">{pendingApproval}</p>
        </section>
        <section className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Approved / active / paused</p>
          <p className="mt-2 text-2xl font-semibold">{activeCount}</p>
        </section>
        <section className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">Completed</p>
          <p className="mt-2 text-2xl font-semibold">
            {experiments.filter((item) => item.status === "completed").length}
          </p>
        </section>
      </div>

      <section className="mt-8 rounded-xl border border-border bg-muted/30 p-5">
        <h2 className="font-semibold">Execution and measurement boundaries</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
          <li>
            Creating or approving a brief does not publish content, change prices or contact
            customers.
          </li>
          <li>
            Recording “In progress” is an operational status only; experiment execution remains
            external and human-controlled.
          </li>
          <li>
            Baseline, target, minimum detectable effect and sample size are recorded assumptions.
            NEXORA does not invent missing values or claim statistical significance.
          </li>
          <li>
            Pricing experiments are limited to research and validation planning; no automated price
            changes are performed.
          </li>
        </ul>
      </section>

      <section className="mt-8 rounded-xl border border-border bg-card p-5">
        <h2 className="text-lg font-semibold">Create experiment brief</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          New briefs start as drafts. Link an accepted strategy recommendation when one exists.
        </p>
        <form action={createGrowthExperiment} className="mt-5 grid gap-4">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1 text-sm">
              Experiment name
              <input
                name="name"
                required
                maxLength={180}
                className="rounded-lg border border-border bg-background px-3 py-2"
                placeholder="e.g. Validate onboarding checklist"
              />
            </label>
            <label className="grid gap-1 text-sm">
              Experiment type
              <select
                name="experimentType"
                required
                defaultValue="discovery"
                className="rounded-lg border border-border bg-background px-3 py-2"
              >
                {Object.entries(typeLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="grid gap-1 text-sm">
            Hypothesis
            <textarea
              name="hypothesis"
              required
              maxLength={2000}
              rows={2}
              className="rounded-lg border border-border bg-background px-3 py-2"
              placeholder="If we change X for segment Y, metric Z should move because..."
            />
          </label>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="grid gap-1 text-sm">
              Customer segment
              <select
                name="segmentId"
                required
                defaultValue=""
                className="rounded-lg border border-border bg-background px-3 py-2"
              >
                <option value="" disabled>
                  Select segment
                </option>
                {options.segments.map((segment) => (
                  <option key={segment.id} value={segment.id}>
                    {segment.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Product
              <select
                name="productSlug"
                required
                defaultValue=""
                className="rounded-lg border border-border bg-background px-3 py-2"
              >
                <option value="" disabled>
                  Select product
                </option>
                {products.map((product) => (
                  <option key={product.slug} value={product.slug}>
                    {product.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Accepted strategy recommendation (optional)
              <select
                name="sourceRecommendationId"
                defaultValue=""
                className="rounded-lg border border-border bg-background px-3 py-2"
              >
                <option value="">No linked recommendation</option>
                {options.recommendations.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="grid gap-1 text-sm">
              Primary metric
              <input
                name="primaryMetric"
                required
                maxLength={160}
                className="rounded-lg border border-border bg-background px-3 py-2"
                placeholder="e.g. activation rate"
              />
            </label>
            <label className="grid gap-1 text-sm">
              Baseline value (optional)
              <input
                name="baselineValue"
                inputMode="decimal"
                className="rounded-lg border border-border bg-background px-3 py-2"
                placeholder="e.g. 12.5"
              />
            </label>
            <label className="grid gap-1 text-sm">
              Target value (optional)
              <input
                name="targetValue"
                inputMode="decimal"
                className="rounded-lg border border-border bg-background px-3 py-2"
                placeholder="e.g. 15.0"
              />
            </label>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="grid gap-1 text-sm">
              Minimum detectable effect (%)
              <input
                name="minimumDetectableEffectPct"
                type="number"
                min="1"
                max="100"
                step="1"
                className="rounded-lg border border-border bg-background px-3 py-2"
                placeholder="Not calculated"
              />
            </label>
            <label className="grid gap-1 text-sm">
              Confidence level
              <select
                name="confidenceLevel"
                defaultValue="95"
                className="rounded-lg border border-border bg-background px-3 py-2"
              >
                <option value="90">90%</option>
                <option value="95">95%</option>
                <option value="99">99%</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Statistical power
              <select
                name="statisticalPower"
                defaultValue="80"
                className="rounded-lg border border-border bg-background px-3 py-2"
              >
                <option value="80">80%</option>
                <option value="90">90%</option>
              </select>
            </label>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            <label className="grid gap-1 text-sm">
              Target sample size (optional)
              <input
                name="sampleSizeTarget"
                type="number"
                min="1"
                step="1"
                className="rounded-lg border border-border bg-background px-3 py-2"
                placeholder="Leave blank if unknown"
              />
            </label>
            <label className="grid gap-1 text-sm">
              Owner
              <input
                name="ownerId"
                maxLength={120}
                className="rounded-lg border border-border bg-background px-3 py-2"
                placeholder="Defaults to current user"
              />
            </label>
            <label className="grid gap-1 text-sm">
              Budget
              <div className="flex gap-2">
                <input
                  name="budget"
                  type="number"
                  min="0"
                  step="0.01"
                  className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2"
                  placeholder="Optional"
                />
                <input
                  name="currency"
                  defaultValue="USD"
                  maxLength={3}
                  className="w-20 rounded-lg border border-border bg-background px-3 py-2 uppercase"
                  aria-label="Currency code"
                />
              </div>
            </label>
          </div>
          <label className="grid gap-1 text-sm">
            Guardrail metrics (one per line)
            <textarea
              name="guardrailMetrics"
              rows={2}
              maxLength={2000}
              className="rounded-lg border border-border bg-background px-3 py-2"
              placeholder={"e.g. refund rate\nsupport tickets per account"}
            />
          </label>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1 text-sm">
              Success criteria
              <textarea
                name="successCriteria"
                required
                rows={3}
                maxLength={2000}
                className="rounded-lg border border-border bg-background px-3 py-2"
                placeholder="Define the threshold and evidence required to call this successful."
              />
            </label>
            <label className="grid gap-1 text-sm">
              Stop criteria
              <textarea
                name="stopCriteria"
                required
                rows={3}
                maxLength={2000}
                className="rounded-lg border border-border bg-background px-3 py-2"
                placeholder="Define safety, cost, quality or time conditions that stop the test."
              />
            </label>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1 text-sm">
              Planned start date
              <input
                name="startsAt"
                type="date"
                className="rounded-lg border border-border bg-background px-3 py-2"
              />
            </label>
            <label className="grid gap-1 text-sm">
              Planned end date
              <input
                name="endsAt"
                type="date"
                className="rounded-lg border border-border bg-background px-3 py-2"
              />
            </label>
          </div>
          <div>
            <button
              type="submit"
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
            >
              Save draft brief
            </button>
          </div>
        </form>
      </section>

      <section className="mt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Experiment register</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Status changes are audited and follow an explicit approval lifecycle.
            </p>
          </div>
          <span className="text-xs text-muted-foreground">{experiments.length} total</span>
        </div>
        {experiments.length ? (
          <div className="mt-4 grid gap-4">
            {experiments.map((item) => {
              const actions = availableActions(item.status);
              return (
                <article key={item.id} className="rounded-xl border border-border bg-card p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
                      {statusLabels[item.status] ?? item.status}
                    </span>
                    <span className="rounded-full border border-border px-2.5 py-1 text-xs">
                      {typeLabels[item.experimentType] ?? item.experimentType}
                    </span>
                    <span className="text-xs text-muted-foreground">Owner: {item.ownerId}</span>
                  </div>
                  <h3 className="mt-3 text-base font-semibold">{item.name}</h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {item.segmentName} · {productNames.get(item.productSlug) ?? item.productSlug}
                  </p>
                  <p className="mt-4 text-sm leading-6">{item.hypothesis}</p>
                  <div className="mt-4 grid gap-3 rounded-lg bg-muted/40 p-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <p className="text-xs text-muted-foreground">Primary metric</p>
                      <p className="mt-1 text-sm font-medium">{item.primaryMetric}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Baseline → target</p>
                      <p className="mt-1 text-sm font-medium">
                        {item.baselineValue ?? "Unknown"} → {item.targetValue ?? "Unknown"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">MDE / sample</p>
                      <p className="mt-1 text-sm font-medium">
                        {item.minimumDetectableEffectPct === null
                          ? "MDE unknown"
                          : `${item.minimumDetectableEffectPct}%`}{" "}
                        ·{" "}
                        {item.sampleSizeTarget === null
                          ? "sample unknown"
                          : item.sampleSizeTarget.toLocaleString("en-US")}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Budget</p>
                      <p className="mt-1 text-sm font-medium">
                        {formatBudget(item.budgetCents, item.currency)}
                      </p>
                    </div>
                  </div>
                  <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">Success criteria</p>
                      <p className="mt-1">{item.successCriteria}</p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-muted-foreground">Stop criteria</p>
                      <p className="mt-1">{item.stopCriteria}</p>
                    </div>
                  </div>
                  {item.guardrailMetrics.length ? (
                    <p className="mt-3 text-xs text-muted-foreground">
                      Guardrails: {item.guardrailMetrics.join(" · ")}
                    </p>
                  ) : null}
                  {item.outcomeSummary ? (
                    <div className="mt-3 rounded-lg border border-border p-3">
                      <p className="text-xs font-medium">Outcome</p>
                      <p className="mt-1 text-sm">{item.outcomeSummary}</p>
                    </div>
                  ) : null}
                  {item.decisionNote ? (
                    <p className="mt-3 text-xs text-muted-foreground">
                      Decision note: {item.decisionNote}
                    </p>
                  ) : null}
                  {actions.length ? (
                    <form
                      action={updateGrowthExperimentStatus}
                      className="mt-4 grid gap-3 border-t border-border pt-4"
                    >
                      <input type="hidden" name="experimentId" value={item.id} />
                      <div className="grid gap-3 md:grid-cols-2">
                        <label className="grid gap-1 text-xs text-muted-foreground">
                          Outcome summary (required to complete)
                          <textarea
                            name="outcomeSummary"
                            rows={2}
                            maxLength={4000}
                            defaultValue={item.outcomeSummary}
                            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                          />
                        </label>
                        <label className="grid gap-1 text-xs text-muted-foreground">
                          Decision note
                          <textarea
                            name="decisionNote"
                            rows={2}
                            maxLength={2000}
                            defaultValue={item.decisionNote}
                            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground"
                          />
                        </label>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {actions.map((action) => (
                          <button
                            key={action.value}
                            type="submit"
                            name="status"
                            value={action.value}
                            className="rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted"
                          >
                            {action.label}
                          </button>
                        ))}
                      </div>
                    </form>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : (
          <p className="mt-4 rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No experiments yet. Create a draft or accept a strategy recommendation first.
          </p>
        )}
      </section>
    </div>
  );
}
