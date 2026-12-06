# G14.2.6 — Stripe Invoice Reconciliation Worker Core

## Scope

Adds a bounded one-page-per-tick orchestration core and immutable source-invoice staging persistence contract. A trusted scheduler/worker adapter supplies tenant-scoped run loading, Stripe page reads, transactional page commits, inventory comparison and audit updates.

## Processing contract

1. Load a run and checkpoint using both run ID and trusted organisation ID.
2. Read exactly one bounded Stripe page.
3. Validate source facts, counters and cursor progress.
4. Atomically stage immutable source invoice facts and advance the checkpoint/run counters. The adapter must accept exact replay and reject a conflicting duplicate without advancing the cursor.
5. On the terminal page, compare the complete staged inventory with local invoice ledger rows.
6. Persist comparison counts and completion timestamps. Discrepancies leave coverage uncertified.
7. A page failure records a sanitized code and preserves the last committed cursor for retry.

The worker core itself performs no direct database writes or Stripe network calls; these are injected ports so the transaction boundary and trusted invocation boundary remain explicit.

## Source staging

The growth_revenue_reconciliation_source_invoices table stores only invoice ID, verified subscription ID, amount, currency, billing reason and invoice-created/paid timestamps. It excludes customer IDs, email, metadata and raw Stripe payloads. Rows are immutable and tenant/run scoped.

## Comparison semantics

The current scanner filters on Stripe invoice created time, therefore the source inventory must be compared against local growth_revenue_events.invoice_created_at over the same half-open window. This is not a paid-date coverage interval. Refund and credit-note scanning remain separate work.

## Certification

A run is not coverage-certified unless pagination completed, local comparison completed, and missing, unmatched, conflicting and failed-page counts are all zero. This phase does not advance growth_revenue_ingestion_watermarks.covered_through.

## Security and operations

- orgId must originate from a trusted internal worker invocation, never browser input.
- The worker executes one page per tick to bound runtime and retry scope.
- Stripe reads are read-only; revenue ledger rows are never inserted or updated.
- No production migration, live Stripe request, secret change or payment/refund action is performed by this change.

## Validation

Unit tests are added for bounded ticks, terminal comparison ordering, discrepancy gating, cursor safety, persistence failure and terminal-run rejection. Tests, typecheck and build require CI or a local project environment.
