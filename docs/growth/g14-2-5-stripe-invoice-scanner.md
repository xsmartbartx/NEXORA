# G14.2.5 — Stripe Paid Invoice Scanner

## Scope

Adds a read-only, one-page Stripe Invoice API reader for paid invoices. It uses a bounded invoice-created time window and Stripe cursor pagination. It is designed to be called by a separately controlled worker that owns reconciliation run/checkpoint persistence.

## Tenant isolation

- The invoice must expose a subscription reference (directly or through `parent.subscription_details`).
- The subscription must already exist in NEXORA's `subscriptions` mapping.
- The Stripe customer ID must exactly match the persisted subscription mapping.
- Stripe metadata, customer email, IP address and caller-supplied tenant hints are never used to assign ownership.
- Unmapped or customer-mismatched invoices are excluded from the target tenant's result.

## Data handling

The scanner returns only invoice ID, verified subscription ID, amount in minor units, currency, billing reason, invoice-created time and paid time. Customer IDs and raw Stripe payloads are not returned or logged.

The page includes raw source count, filtered target-tenant records, cursor progress, pagination completion and source snapshot time. An empty page with `has_more=true` is rejected by the cursor contract rather than treated as complete.

## Explicit boundaries

- This scanner reads only the paid invoice stream. Refund and credit-note source scanning is a separate follow-up.
- It reads one page per invocation. A worker must persist each checkpoint only after the page is processed, resume from the stored cursor, and run the local-ledger comparison after the final page.
- It does not write revenue events, reconciliation runs/checkpoints, exceptions or coverage watermarks.
- The time window filters Stripe invoice `created` time; it must not be interpreted as a paid-date coverage certificate.
- No production credentials are accessed by this change; no live Stripe request, test-mode replay, migration or payment/refund action is performed.

## Validation

Unit tests cover normalization, current subscription reference shape, monetary validation, tenant mapping, customer mismatch and rejection of metadata-based tenant fallback. Tests, typecheck and build have not been executed in this environment.
