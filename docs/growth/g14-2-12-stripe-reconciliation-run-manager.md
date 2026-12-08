# G14.2.12 — Stripe reconciliation run manager and backfill orchestrator

## Purpose

Create bounded reconciliation runs automatically from trusted subscription mappings, so the existing invoice and adjustment workers have durable work to claim. The manager does not call Stripe and does not alter revenue facts.

## Scheduling contract

- Tenant IDs are discovered from distinct subscription org IDs with persisted Stripe subscription mappings. No tenant ID is accepted from a request body.
- The planner creates deterministic UTC calendar-month windows, oldest first. Calendar months are at most 31 days and use half-open time bounds.
- Default lookback is 12 calendar-month windows, including the current month; the supported range is 1–36 windows.
- Both invoice-paid and revenue-adjustment streams are planned independently.
- At most one new window per tenant/stream is created in one scheduler pass. The current month is scanned in the current generation and is scanned again as a closed month in the next generation. The next month is not queued until the previous month is completed.
- The default global creation cap is five runs per pass; organisation discovery is capped at 100.
- Each monthly scheduler generation has a stable idempotency key per tenant, stream and window. Completed historical windows can therefore be rescanned in later months; the same generation cannot enqueue duplicates. Existing non-completed windows and overlapping active/failed windows block further planning for that tenant/stream until resolved.
- A PostgreSQL transaction-scoped advisory lock serialises concurrent planning for the same tenant/stream. Run creation and checkpoint creation occur in the same transaction.
- Migration 0029 adds an immutable schedule key and a unique tenant/stream/key index. Existing run rows receive a legacy key during migration.

## Runtime integration

The authenticated internal POST cron route invokes the manager before discovering runnable tenants. It then dispatches the existing leased workers with the existing combined five-job cap. The response exposes aggregate scheduling counts only.

## Safety and correctness boundaries

- Stripe access remains read-only and is performed only by the existing bounded scanners.
- No webhook ingestion, local revenue ledger mutation, payment/refund action, watermark advancement or coverage certification is added.
- Failed or partial runs are not silently reset. They block subsequent windows and require explicit operational recovery.
- Stripe list pagination is not an immutable point-in-time snapshot; a completed scan is not a certified completeness claim.
- The manager does not create historical windows for organisations without a persisted Stripe subscription mapping.

## Validation

Unit tests cover bounded scheduler input, deterministic UTC month planning, leap-year month lengths and the 31-day source bound. Tests, typecheck, build, PostgreSQL concurrency/integration checks and Stripe test-mode replay must still be run in the repository environment before production use.
