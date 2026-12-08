# G14.2.13 — Reconciliation Operations, Health and Recovery

## Internal health snapshot

GET /internal/cron/growth-revenue-reconciliation/health

- Protected by the same constant-time Bearer CRON_SECRET check as the worker endpoint.
- Returns aggregate counts by stream/status, active and failed run totals, expired leases, stale queued/partial runs, oldest queued age and the latest ten failed run references.
- Never returns tenant/org identifiers, provider payloads, Stripe customer data, or credentials.
- healthy means no failed runs, expired active leases or stale queued/partial runs were observed at query time; it is an operational signal, not a financial completeness certification.

## Controlled recovery

POST /internal/cron/growth-revenue-reconciliation/retry

Request body:
```json
{
  "runId": "UUID of failed run",
  "requestId": "caller-generated UUID idempotency key"
}
```

- Requires the cron Bearer secret.
- Only a terminal failed run with worker_attempts_exhausted can be recovered.
- A retry creates a new run and checkpoint for the same tenant, stream and time window. The original failed run is immutable and retained.
- The new run references its source through recovery_of_run_id; the relationship is tenant-scoped and immutable.
- At most three recovery children may be created for one failed source run.
- Request idempotency is enforced by a stable recovery:<source-run>:<request-id> schedule key.
- An active overlapping run blocks recovery. The operation takes the same tenant/stream advisory lock as the scheduler.
- A successful recovery child resolves the failed predecessor for future monthly scheduling; the original failure remains visible in audit history.
- Run creation, checkpoint creation and audit event insertion commit atomically.

## Operational safety

- No run is reset in place; terminal audit records are not rewritten.
- No Stripe write API is called. Workers continue to use bounded read-only scanners.
- No watermark advancement or coverage certification is added.
- Manual recovery is capped and requires an explicit operator request. No automatic retry loop is introduced.
- The health and retry routes are internal machine-authenticated endpoints, not browser-facing customer APIs.

## Validation

Unit tests cover recovery request validation, stable idempotency keys and the recovery cap. Route/database integration tests, migration 0030 validation, typecheck, build and worker replay still need to run in the repository CI/runtime environment.
