# G14.2.7 — Stripe Worker Database Adapter

## Delivered

- Drizzle schema and package exports for the immutable invoice source staging table introduced in migration 0026.
- PostgreSQL adapter implementing the G14.2.6 worker ports.
- Tenant- and run-scoped run/checkpoint loading.
- Transactional page commit: immutable source facts, checkpoint advancement and run counters are committed together.
- Exact replay of already-staged invoice facts is accepted; a replay with changed financial facts is rejected.
- Local comparison uses a full outer join on Stripe invoice ID, scoped by organisation and the same half-open invoice-created window used by the scanner.
- Run completion persists matched, missing, unmatched and conflicting counts.
- Failure handling increments the run's failed-page counter without moving the checkpoint.
- Billing package exports for the database adapter.

## Integrity handling

Unmapped, rejected and customer-mismatch records increment the run's integrity conflict counter. Records belonging to another tenant are counted by the scanner but are not treated as this tenant's source integrity failure.

The source snapshot timestamp is captured on the first committed page and is not rewritten on subsequent pages, respecting the append-only/monotonic run-ledger trigger contract.

## Certification restriction

Stripe's invoice list pagination does not expose a stable point-in-time snapshot token. A clean full scan and a clean local comparison are useful reconciliation evidence, but they do not prove a consistent source snapshot while invoices may change during pagination. The worker therefore deliberately returns `coverageCertified: false`. It does not advance `covered_through`.

A future certification design needs an authoritative source snapshot or a bounded overlap-and-reconciliation strategy with explicit convergence proof.

## Operational boundary

This PR does not register a scheduler, queue consumer, HTTP endpoint or public invocation route. The adapter receives a page-scanner function from a trusted internal worker. Organisation identity must come from that trusted invocation, never browser input.

No revenue ledger rows are inserted or updated. No Stripe payment/refund action, live API request, secret modification or production migration is performed.

## Validation

Tests are added/updated, but have not been executed in this environment. Typecheck, build, database migration validation and integration tests remain required.
