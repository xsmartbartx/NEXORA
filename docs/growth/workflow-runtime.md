# Growth Engine G11 — Workflow Runtime

**Status:** durable queue primitives and an organisation-scoped operations view. No autonomous worker is deployed by this change.

## Queue contract

- Only workflow keys registered in `WORKFLOW_DEFINITIONS` can be enqueued.
- Enqueue is tenant-scoped and idempotent on `(org_id, idempotency_key)`.
- Reusing an idempotency key with a different workflow/resource request is rejected.
- The initial manual queue exposes internal-only jobs: report snapshot, analytics aggregation, content preparation and CRM segment refresh.
- Provider-side jobs (social publishing, email delivery and content publishing) are registered as external and explicitly rejected until provider executors, credential resolution and egress controls are separately reviewed.

## Worker lease lifecycle

1. A worker calls `claimNextWorkflowRun` with a stable worker identifier.
2. The runtime selects one due internal job in a transaction using row-level `FOR UPDATE SKIP LOCKED`.
3. Claim increments the attempt counter and assigns a random lease token, worker ID and expiry timestamp.
4. The worker periodically calls `heartbeatWorkflowRun`.
5. Completion and failure require the current unexpired lease token; stale workers cannot mutate a reclaimed job.
6. Retryable failures use bounded exponential backoff. Exhausted jobs enter `dead_letter`.
7. `requeueExpiredWorkflowLeases` recovers jobs whose worker lease expired.

## Delivery semantics

This is **at-least-once**, not exactly-once. A worker can lose its lease after a downstream system accepted a request but before completion was recorded. Any future provider executor must pass the persisted idempotency key to the provider where supported and implement reconciliation for providers without idempotency support.

## Approval and tenant boundaries

- Every read and mutation is scoped by the organisation ID or by an unguessable run ID plus lease token.
- The claim query re-checks connected integration state and, for approval-gated jobs, approved status, organisation ownership and that the approved content version is still the latest version.
- Lease tokens are never returned by the Console read model.
- Error messages are not persisted; only constrained machine-readable error codes are stored.
- No credential value is loaded, logged or sent to a worker by this package.

## Not included

- A continuously running worker process, scheduler or autoscaler.
- External API calls, OAuth, secret-manager integration or webhook ingestion.
- Exactly-once guarantees or automatic compensation for external side effects.
- A production rollout or database migration execution.

The next slice should add a separately deployed worker service with graceful shutdown, bounded concurrency, health/readiness endpoints, metrics, and provider-specific adapters only after secret and approval controls are in place.
