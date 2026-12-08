# G14.2.10 — Stripe Refund & Credit Note Scanner

## Scope delivered

- Adds a bounded, read-only Stripe scanner for Refunds and Credit Notes.
- Scans both collections within the same validated half-open creation-time window.
- Uses independent opaque pagination cursors for refunds and credit notes, so one exhausted collection does not stop the other.
- Refund invoice linkage is accepted only from an expanded Stripe Charge `charge.invoice` relation.
- Credit note invoice linkage is accepted only from its Stripe `invoice` relation.
- Tenant ownership is resolved only through the local paid-invoice ledger (`growth_revenue_events`).
- Stripe metadata, customer email, browser values and inferred relationships are never used for tenant assignment.
- Captures refund states `pending`, `succeeded`, `failed`, and `canceled`; captures credit-note states `issued` and `void`.
- Rejects malformed financial facts and records currency mismatches separately.
- Exports pure normalizers/classification helpers and a bounded scanner.

## Data handling

The scanner returns only opaque Stripe object IDs, invoice IDs, adjustment type/status, amount in minor units, lowercase currency and source event time. It does not return customer identifiers, email, metadata or raw Stripe payloads.

## Explicit limitations

- This increment is a source scanner and pure classification layer. It does not yet persist adjustment source pages, create adjustment-stream checkpoints, or compare the complete Stripe adjustment inventory with the local adjustment ledger.
- Refund linkage requires Stripe to return an expanded Charge with a non-null invoice relation. Refunds without that direct relation remain rejected/unmapped; the scanner does not guess via payment intent, metadata or timing.
- The scanner is read-only and does not create, update, cancel or issue refunds or credit notes.
- No ingestion watermark is advanced and no coverage certification is produced.
- Stripe list pagination is not an immutable point-in-time snapshot.
- Tests are added but have not been executed in this environment. Typecheck, build, Stripe test-mode replay, database integration tests and deployment have not been run.

## Next increment

G14.2.11 should add immutable source-adjustment staging, a dedicated `revenue_adjustment` checkpoint/worker path, full-outer-join comparison against `growth_revenue_adjustments`, and lifecycle-aware reconciliation for refund state observations and credit-note voids.
