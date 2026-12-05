# G14.2.2 — Stripe Revenue Ingestion Integrity

**Status:** implementation slice; CI, typecheck, migration review and operational replay testing required.  
**Milestone:** G14.2.2.  
**Scope:** connect signed Stripe webhook processing to the G14.2.1 revenue-integrity watermarks and exception register.

## Implemented

- Adds a server-only revenue-ingestion integrity writer in `packages/billing`.
- Uses deterministic SHA-256 exception keys scoped by Stripe source, organisation, exception type and event/object identity.
- Upserts exceptions idempotently; occurrence counts and last-seen timestamps advance without reopening resolved records.
- Writes `invoice_paid` heartbeat only after a paid invoice has been inserted or an exact idempotent replay has been confirmed.
- Resolves invoice tenant ownership through the existing verified Stripe-subscription-to-organisation mapping. Signed metadata is only a consistency check; it is not used as a standalone tenant mapping.
- Writes `revenue_adjustment` heartbeat only after a refund/credit-note fact has been inserted or an exact replay has been confirmed.
- Records verified invoice currency mismatches and invalid adjustment amounts/currencies as organisation-scoped exceptions.
- Detects invoice identity conflicts and adjustment identity conflicts rather than treating every `ON CONFLICT DO NOTHING` as a successful replay.
- Marks the relevant stream degraded and increments its failure counter when a verified tenant-scoped processing conflict or write failure is detected.
- Stores no raw webhook body, customer contact data, email address, IP address or unverified tenant metadata.

## Important semantics and limitations

- Webhook success updates `last_success_at`, operational status and failure counters only. It never advances `covered_through`: an individual event cannot prove historical completeness, especially with out-of-order delivery.
- An adjustment whose invoice has not yet been mapped to a verified NEXORA revenue row is not assigned to an organisation. The integration deliberately does not infer tenant ownership from customer IDs, email, IP or metadata. Such cases still require a trusted reconciliation/backfill path.
- The adjustment ledger is append-only. A refund already stored as `pending` cannot be updated in place to `succeeded`; the later conflicting state is recorded as `refund_status_transition_unapplied` and the stream is degraded. A separate immutable state-transition ledger or a carefully designed schema change is required to represent this lifecycle without rewriting history.
- A successful webhook heartbeat is not accounting certification, source completeness, recognised revenue or campaign attribution.
- Subscription entitlement processing remains unchanged. No Stripe API calls, payment/refund actions, webhook secret changes or production migration execution are included.

## Validation status

- Added pure unit tests for deterministic, tenant/type/identity-scoped exception keys.
- Tests, typecheck and build have **not** been executed in this environment.
- CI and manual review are required before merge.
- This draft is stacked on G14.2.1 (#177), which itself depends on G14.2 (#176) and G14.1 (#175).
