# G13.2 — Revenue Intelligence: refund and credit-note adjustments

## Purpose

Record organisation-owned Stripe invoice-paid facts in NEXORA and expose gross paid invoice aggregates in Growth Console. This is the first slice of Revenue Intelligence, not a complete accounting, profitability or attribution system.

## Data flow

1. Stripe sends `invoice.paid` to the existing webhook endpoint.
2. The endpoint verifies the Stripe signature before dispatching the event.
3. Billing resolves the invoice subscription to an organisation using the existing subscription read model. If webhook delivery is out of order, it may use the signed invoice's subscription-details metadata snapshot.
4. The stored Stripe customer ID must match the known subscription row. If a signed invoice identifies a NEXORA organisation but its subscription mapping has not arrived yet, processing returns a retryable error; it never creates revenue records from metadata alone.
5. The ledger inserts one immutable row per Stripe invoice. Unique event and invoice IDs make redelivery idempotent. Database triggers prevent updates; organisation deletion is the only supported removal path.
6. Console queries aggregate invoice counts and gross paid amounts by currency, scoped to the active organisation.

## Stored fields

- Organisation ID
- Stripe event, invoice, subscription and customer identifiers
- Amount paid in Stripe's integer minor currency units (currency-specific exponent)
- Lowercase ISO-style currency code
- Billing reason
- Invoice creation timestamp and paid timestamp

No customer email, name, address, payment method or raw Stripe payload is persisted.

## Reporting semantics

- The dashboard reports **gross paid invoice amounts**, not net revenue or recognised accounting revenue.
- Values are never summed across different currencies.
- Refunds and credit notes are recorded in a separate append-only ledger and grouped by currency, type and status. Disputes, chargebacks and tax reconciliation are not included yet.
- A zero-value paid invoice remains a paid invoice record and is counted.
- No CAC, LTV, conversion-to-revenue, campaign ROI or profitability is inferred.
- Existing subscriptions are an entitlement read model and are not used to invent historical revenue.

## Privacy and lifecycle

Organisation deletion purges the NEXORA revenue ledger in the same database transaction as subscription and audit data. Stripe retains its own invoices under Stripe's applicable retention and legal obligations.

## Migration and rollout

Migration `0020_growth_revenue_events.sql` creates the paid-invoice ledger. Migration `0021_growth_revenue_adjustments.sql` creates the append-only adjustment ledger and indexes. It must be applied through the normal database migration process before invoice events can be stored. The Stripe webhook endpoint must also be subscribed to `invoice.paid`, `charge.refunded`, `credit_note.created` and `credit_note.voided` events in the Stripe dashboard. No production migration or Stripe endpoint configuration is executed by this pull request.

## Next slices

- G13.2: refund, credit-note and dispute adjustments with an append-only adjustment ledger.
- G13.3: explicit organisation-reviewed mapping between paid customers, CRM leads and campaigns.
- G13.4: currency-aware cost ledger and CAC/ROI reporting only when cost data is sufficiently complete.
- G13.5: cohort-based retention and LTV after reliable customer identity and refund history exist.
