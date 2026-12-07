# G14.2.11 — Stripe Revenue Adjustment Reconciliation Worker

## Delivered

- Adds immutable per-run staging for Stripe Refund and Credit Note source facts.
- Adds Drizzle schema registration for the staging table.
- Adds migration 0028 and registers it in the Drizzle journal.
- Raises the persisted checkpoint cursor limit from 255 to 2048 characters. This accommodates the opaque dual-cursor token produced by the G14.2.10 scanner.
- Adds a leased `revenue_adjustment` worker path using the existing reconciliation run/checkpoint and worker lease tables.
- Claims at most one run and processes at most one Stripe page per invocation.
- Commits staged facts, checkpoint advancement, run counters and source-integrity counts in one transaction.
- Detects conflicting replays instead of overwriting immutable source facts.
- Compares the complete staged source inventory with the tenant's local adjustment ledger using a full outer join.
- Uses the latest refund lifecycle observation when comparing refund status; conflicting facts at the same latest event timestamp are marked ambiguous rather than resolved by arrival order. Credit-note status is compared with the append-only adjustment ledger.
- Accounts for webhook/source creation-time differences by including local ledger rows that match a staged source object even when the webhook timestamp falls outside the scan window.
- Extends the existing authenticated cron endpoint to process both invoice-paid and revenue-adjustment streams, with a combined cap of five jobs per tick and interleaved stream selection.

## Persistence

The new table `growth_revenue_reconciliation_source_adjustments` stores only:
- organisation and run IDs;
- opaque Stripe object and invoice IDs;
- adjustment type and observed status;
- amount in minor units and lowercase currency;
- source object creation time and source observation timestamp.

The table is tenant-scoped through a composite foreign key to the reconciliation run and protected by an append-only trigger.

## Reconciliation semantics

The worker reports:
- `localRecordsMatched`: source and local object facts agree;
- `missingLocalRecords`: source object is not present in the local adjustment ledger;
- `unmatchedLocalRecords`: local adjustment has no corresponding source object in the scanned inventory;
- `conflicts`: matching object IDs have differing invoice, status, amount or currency, plus source classification integrity issues.

Refund status comparison prefers the latest row in `growth_revenue_refund_status_events`; if no lifecycle event exists, it falls back to the original adjustment ledger status.

## Boundaries

- Stripe reads only; no refund creation, cancellation, credit-note issuance, payment mutation or ledger mutation.
- No ingestion watermark advancement and no coverage certification. Stripe list pagination is not an immutable point-in-time snapshot.
- Refunds without a verified expanded Charge-to-Invoice relation remain rejected/unmapped.
- No migration was executed against a live database.
- The scheduler route is updated in source but no deployment or scheduled invocation was performed.

## Validation status

Unit tests are added for worker input validation. They have not been executed in this environment. Typecheck, build, database migration validation, PostgreSQL transaction/concurrency tests, Stripe test-mode replay and deployment have not been run.

## Follow-up

Before production use:
1. Run billing and database package tests, typecheck and build.
2. Validate migration 0028 against a disposable PostgreSQL database and the full stacked migration chain.
3. Add database integration tests for lease fencing, idempotent page replay, checkpoint rollback protection, immutable source rows and full-outer-join outcomes.
4. Verify Stripe SDK types for the nested refund Charge expansion and credit-note list API against the pinned SDK version.
5. Confirm the cron route's five-job combined budget fits the hosting provider's request duration.
