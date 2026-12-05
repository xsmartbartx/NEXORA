# G14.2.3 — Refund Lifecycle & Reconciliation Hardening

**Status:** implementation slice; CI, typecheck, migration review and operational replay tests are still required.  
**Dependency:** G14.2.2 (#179), G14.2.1 (#177), G14.2 (#176), G14.1 (#175).

## Implemented

- Adds `growth_revenue_refund_status_events`, an organisation-scoped append-only ledger for Stripe refund status observations.
- Preserves both `pending` and `succeeded` observations without updating or deleting the original `growth_revenue_adjustments` row.
- Makes refund status writes idempotent on organisation + Stripe event/object identity.
- Orders lifecycle observations by the signed Stripe event creation timestamp, not webhook arrival time or refund creation time.
- Resolves the latest status per refund object for a reconciliation period.
- Treats conflicting statuses or financial facts with the same event timestamp as `ambiguous`; does not guess an order.
- Excludes ambiguous refund amounts from net cash subtraction and exposes them separately as `ambiguousRefundMinor` and `ambiguousRefundCount`.
- Uses the same organisation-scoped paid-invoice ledger to validate refund invoice references, including invoices paid in prior periods.
- Retains the legacy adjustment ledger as a fallback for historical refunds without lifecycle observations.

## Reconciliation semantics

- A refund status transition is a new immutable fact, not an update to an earlier row.
- For a period, the reconciliation uses the latest lifecycle observation for each refund object whose Stripe event timestamp falls inside the half-open interval `[start, end)`.
- Pending refunds remain separate from succeeded refunds.
- Only succeeded refunds reduce `netCashCollectedMinor`.
- Ambiguous refund states are visible but are not netted.
- Credit notes and disputes remain separate from cash refunds.
- Currency partitioning remains strict; no FX conversion or cross-currency netting is performed.
- Source coverage remains `not_certified`. This stage does not claim that all historical Stripe events have been fetched.

## Boundaries and remaining work

- The current webhook path records refund observations delivered through `charge.refunded`; it does not yet implement a Stripe API backfill/polling worker.
- No automatic advancement of `covered_through`.
- No direct Stripe API retrieval, payment/refund action, production migration execution or accounting certification.
- Events with indistinguishable timestamps and conflicting facts remain explicitly ambiguous and require reconciliation/backfill evidence.

## Validation

- Added pure tests for event ordering, ambiguous timestamps, object isolation and invalid amounts.
- Added reconciliation coverage proving ambiguous refunds do not reduce net cash.
- Tests, typecheck and build have **not** been run in this environment.
- CI, database migration review and replay testing are required before merge.
