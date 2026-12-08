# G14.2.8 — Leased Stripe Invoice Worker Runtime

## Delivered

- Migration 0027 adds lease token hash, lease expiry and monotonic worker-attempt count to reconciliation runs.
- Atomic per-organisation claim uses PostgreSQL `FOR UPDATE SKIP LOCKED`.
- One invocation claims at most one `invoice_paid` run and processes at most one Stripe page.
- Lease token is generated randomly; only its SHA-256 hash is stored.
- The database adapter fences page commits, run completion and failure updates against a stale lease token.
- Lease release is conditional on the same token hash, so an old worker cannot release a newer worker's lease.
- Expired leases allow safe recovery after process termination.
- Runs are terminalized after 12 worker attempts; failure code is sanitized.
- Runtime input validation bounds page size to 1–100 and lease duration to 30 seconds–15 minutes.
- Unit tests cover runtime input validation.

## Invocation model

The exported `runOneStripeInvoiceWorkerJob` is an internal runtime function. It must be invoked by a trusted scheduler or queue consumer with an organisation ID obtained from a trusted source. It must not be exposed as an unauthenticated HTTP endpoint or accept organisation identity from a browser.

This PR does not register a recurring cron schedule, queue subscription, public API route or hosted worker process. It provides the leased execution primitive for a deployment-specific scheduler integration.

## Failure and retry semantics

- A worker claims a run only if no unexpired lease exists.
- A claim increments the monotonic attempt count.
- A failed page keeps the last committed checkpoint; the run becomes partial and is eligible for retry after lease release.
- If the process exits unexpectedly, the lease expires and a later invocation can reclaim the run.
- A stale worker cannot commit a page or complete a run after another attempt has taken ownership.
- After 12 claims, an expired/unleased run is marked failed and is no longer automatically retried.

## Data and safety boundaries

- Stripe reads remain read-only.
- No revenue ledger records are inserted or mutated.
- No watermark is advanced and coverage certification remains disabled because Stripe list pagination has no immutable as-of snapshot.
- Refund and credit-note scanning remain outside this runtime.
- Migration 0027 is added to the journal but is not executed against any database.
- No live Stripe API call, secret change, payment or refund action is performed.

## Validation

Unit tests are added for runtime argument validation. Tests, typecheck, build, migration execution and database concurrency/integration tests have not been run in this environment.
