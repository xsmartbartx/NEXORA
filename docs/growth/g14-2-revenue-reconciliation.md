# G14.2 — Revenue Reconciliation Engine

**Status:** implementation slice; review, CI and data-contract validation required.  
**Milestone:** G14.2.  
**Scope:** read-only, organisation-scoped reconciliation of verified paid invoices and the existing revenue-adjustment ledger.

## Implemented

- Reads paid invoice events and adjustment rows for the authenticated organisation only.
- Uses a half-open UTC reporting interval: `[start, end)`.
- Resolves adjustment invoice references against the organisation's immutable paid-invoice ledger, including invoices paid before the selected reporting period.
- Calculates gross paid invoice amounts and subtracts only `refund/succeeded` adjustments from net cash collected.
- Reports pending refunds separately.
- Reports issued credit notes and disputes separately; neither is silently netted from cash.
- Partitions all totals by ISO currency. No implicit FX conversion is performed.
- Leaves unmatched or currency-mismatched adjustments unassigned and excludes them from net cash.
- Uses integer minor units and rejects unsafe amounts.
- Returns `provisional` when ledger rows exist and `unavailable` for an empty ledger. It never labels the result verified because no certified ingestion watermark/completeness manifest exists yet.

## Explicit non-goals

- No Stripe API calls, webhook changes, payment actions or billing configuration changes.
- No campaign attribution, CAC, ROI, recognised revenue, MRR or ARR.
- No inferred invoice matching by customer, email, IP, timestamp proximity or browser-provided tenant.
- No cross-currency aggregation.
- No production migration is introduced by this milestone.

## Required follow-up

G14.2.1 should add a trusted ingestion watermark and reconciliation exception register. G14.3 can then join a verified invoice to a valid first-party attribution reference only after tenant and invoice ownership are established.
