import type { Metadata } from "next";
import { WORKFLOW_DEFINITIONS } from "@nexora/workflow-runtime";
import { enqueueManualGrowthWorkflow, listGrowthWorkflowRuns } from "./actions";

export const metadata: Metadata = {
  title: "Workflow Runtime",
};

const statusLabels: Record<string, string> = {
  queued: "Queued",
  running: "Running",
  succeeded: "Succeeded",
  failed: "Failed",
  dead_letter: "Dead letter",
  cancelled: "Cancelled",
};

function formatDate(value: Date | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}

export default async function GrowthAutomationPage() {
  const { runs, counts } = await listGrowthWorkflowRuns();
  const internalWorkflows = Object.entries(WORKFLOW_DEFINITIONS).filter(
    ([, definition]) => definition.executionClass === "internal",
  );

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-10">
      <header>
        <p className="text-sm font-medium text-link">NEXORA · Growth Engine</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Workflow Runtime</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
          Tenant-scoped queue, worker leases, retries and dead-letter visibility. This release
          queues and manages internal jobs; it does not start provider-side actions or run a
          background worker automatically.
        </p>
      </header>

      <section className="mt-8 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Queued", counts.queued],
          ["Running", counts.running],
          ["Succeeded", counts.succeeded],
          ["Failed", counts.failed],
          ["Dead letter", counts.dead_letter],
          ["Cancelled", counts.cancelled],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
          </div>
        ))}
      </section>

      <section className="mt-10 rounded-xl border border-border bg-card p-5">
        <h2 className="font-semibold">Queue an internal workflow</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          These jobs are recorded with tenant ownership and idempotency. A separately deployed
          worker is required to claim and process them.
        </p>
        <form action={enqueueManualGrowthWorkflow} className="mt-4 flex flex-wrap items-end gap-3">
          <label className="grid min-w-64 flex-1 gap-2 text-sm">
            Workflow
            <select
              name="workflowKey"
              required
              defaultValue={internalWorkflows[0]?.[0]}
              className="h-10 rounded-lg border border-border bg-background px-3"
            >
              {internalWorkflows.map(([key, definition]) => (
                <option key={key} value={key}>
                  {definition.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            className="h-10 rounded-lg border border-border px-4 text-sm font-medium transition-colors hover:bg-muted"
          >
            Queue workflow
          </button>
        </form>
      </section>

      <section className="mt-10">
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Recent workflow runs</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Latest 40 runs belonging to the active organisation.
            </p>
          </div>
          <span className="rounded-full border border-border px-3 py-1.5 text-xs text-muted-foreground">
            No secrets or lease tokens exposed
          </span>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-border">
          {runs.length === 0 ? (
            <p className="p-6 text-sm text-muted-foreground">
              No workflow runs yet. Queue an internal workflow to create the first run.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {runs.map((run) => (
                <article
                  key={run.id}
                  className="flex flex-wrap items-center justify-between gap-4 p-4"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-medium">{run.workflowKey}</h3>
                      <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                        {statusLabels[run.status] ?? run.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {run.triggerType} · {run.id.slice(0, 8)} · attempt {run.attemptCount}/
                      {run.maxAttempts}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Created {formatDate(run.createdAt)}
                      {run.claimedBy ? ` · Worker ${run.claimedBy}` : ""}
                      {run.leaseExpiresAt ? ` · Lease until ${formatDate(run.leaseExpiresAt)}` : ""}
                    </p>
                    {run.errorCode ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Error code: {run.errorCode}
                      </p>
                    ) : null}
                  </div>
                  <div className="text-right text-xs text-muted-foreground">
                    <p>Available {formatDate(run.availableAt)}</p>
                    <p className="mt-1">Finished {formatDate(run.finishedAt)}</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="mt-8 rounded-xl border border-border bg-muted/30 p-5">
        <h2 className="font-semibold">Execution guarantees and limits</h2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
          <li>Workers claim jobs transactionally with row locks and SKIP LOCKED.</li>
          <li>Heartbeat, completion and failure require the current lease token.</li>
          <li>Retries use bounded exponential backoff; exhausted jobs enter dead-letter state.</li>
          <li>Expired leases are recoverable; delivery is at-least-once, not exactly-once.</li>
          <li>
            External publishing, email and CRM writes are intentionally not claimable in this
            release.
          </li>
        </ul>
      </section>
    </main>
  );
}
