# G14.2.4 — Stripe Backfill & Source Verification

## Purpose
Introduce durable run/checkpoint contracts for a future read-only Stripe source scan. Partial pagination, retries, source coverage and local discrepancies are explicit and auditable.

## Included
- `growth_revenue_reconciliation_runs`: tenant-scoped run ledger with bounded time window, stream, source snapshot timestamp, scan/match/discrepancy counters and terminal status.
- `growth_revenue_reconciliation_checkpoints`: tenant-scoped resumable cursor and monotonic page/record counters.
- Database constraints and triggers protect run identity, progress counters, pagination completion and audit retention.
- Pure helpers validate half-open Unix-second windows (maximum 31 days), page sizes (1–100), cursor advancement and strict coverage-certification prerequisites.
- Tests cover invalid windows, page-size limits, cursor replay and certification gates.

## Certification contract
A run is eligible for coverage certification only when status is `completed`, pagination is complete, source snapshot time is recorded, local comparison is complete, and missing source records, unmatched local records, conflicts and failed pages are all zero. A webhook heartbeat or a single successful page must never advance `covered_through`.

## Explicitly not implemented
This milestone does **not** call the Stripe API, create a worker/scheduler, write backfill records, advance production watermarks, or execute migrations. It adds the persistence and validation contract only. API credentials, rate limits, source-query strategy and verified tenant-mapping policy must be wired into a separately reviewed worker before coverage can be certified.

No customer email, IP address, raw Stripe payload or secret is stored in the run/checkpoint tables. Stripe object IDs are cursor references only. Organisation ownership must be established through existing verified invoice/subscription mappings, never inferred from customer contact data or unverified metadata.

## Validation status
Automated tests are added but have not been executed in this environment. Typecheck, build, migration review and Stripe test-mode replay remain required.
