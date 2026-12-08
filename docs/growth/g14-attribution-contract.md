# Growth Engine G14 — Campaign and Revenue Attribution Contract

**Status:** design contract; no production data path or financial KPI is enabled by this document.  
**Base:** G13.2 revenue adjustment ledger (feat/growth-revenue-adjustments).  
**Purpose:** define the evidence and reconciliation rules required before Growth may report campaign-attributed revenue, CAC, ROI or customer conversion.

## 1. Decision

G14 establishes a strict measurement contract between Growth acquisition records and the verified NEXORA revenue ledger.

The contract must preserve the boundary between:
- operational marketing activity (campaigns, leads, touchpoints and content);
- verified billing facts (paid invoices and their adjustments);
- attribution hypotheses (which campaign may have influenced an outcome);
- business KPIs (CAC, attributed revenue, ROI and payback).

A marketing touchpoint is not proof of a sale. A paid invoice is not proof that a campaign caused the sale. Revenue attribution is unavailable until both sides are joined through a deterministic, auditable and organisation-scoped identity reference.

## 2. Source-of-truth map

| Fact | Authoritative source | Growth responsibility |
|---|---|---|
| Product identity and lifecycle | Product Registry | Reference stable product slug/ID; never copy lifecycle as authority |
| Campaign, channel and UTM policy | Growth | Own campaign metadata and versioned tagging rules |
| Lead and consent state | Growth lead register / approved CRM source | Keep minimal contact data and consent evidence |
| Lead touchpoints | Append-only Growth touchpoint ledger | Preserve source, medium, campaign and event time |
| Paid invoice | Verified Stripe invoice ledger (growth_revenue_events) | Read verified tenant-resolved billing facts |
| Cash refund / credit note | Revenue adjustment ledger (growth_revenue_adjustments) | Display separately and apply the rules in §4 |
| Ad spend | Verified channel billing/import source | Record currency, period, source and import freshness |
| Product activation | NEXORA product telemetry | Use a documented activation event definition per product |

No source may overwrite another source's authoritative fact. Imported records must retain their source identifiers and observation timestamps.

## 3. Attribution identity contract

### 3.1 Allowed join

Revenue may be associated with a campaign only when a trusted first-party flow creates an opaque attribution reference and the server persists its relationship to:
- the active NEXORA organisation;
- the campaign and eligible touchpoint;
- the product context, if known;
- the originating checkout or subscription reference after a verified billing event exists.

The reference must be random, non-semantic and non-reversible. It must not contain email addresses, names, organisation names, UTM values or other personal data.

### 3.2 Prohibited joins

Do not infer campaign attribution by:
- matching email addresses against Stripe customer data;
- trusting browser-supplied org_id, product_slug, campaign IDs or Stripe metadata as tenant proof;
- matching timestamps or IP addresses heuristically;
- treating an untagged invoice as direct traffic;
- using a model-generated explanation as evidence of causation.

Tenant ownership must continue to be resolved from the verified subscription/invoice mapping already used by the revenue ledger. Unknown or ambiguous ownership remains unassigned and is excluded from tenant revenue reporting.

### 3.3 Consent and retention

Person-level marketing attribution must not run unless the applicable consent/lawful-basis checks and retention/deletion rules have been reviewed. Consent to marketing communication is distinct from analytics consent and must remain a separate field. Suppression state must be respected before any future outbound communication. This contract does not authorise marketing messages.

## 4. Revenue calculation rules

All monetary values remain integer minor units with an ISO currency code. Never combine currencies or infer a currency from a product plan.

| Measure | Definition | Reporting status |
|---|---|---|
| Gross paid invoices | Sum of verified paid invoice amounts | Verified billing fact |
| Succeeded cash refunds | Sum of refunds with succeeded status | Verified adjustment |
| Pending refunds | Sum of pending refunds, shown separately | Pending; not subtracted |
| Credit notes | Sum grouped by created/voided state | Informational adjustment; not automatically netted against cash |
| Net cash collected | Gross paid invoices minus succeeded cash refunds, same currency and supported period | Derived cash metric |
| Disputes / chargebacks | Separate ledger category once charge-to-invoice mapping is verified | Unavailable until mapped |
| Recognised revenue | Accounting measure requiring tax, timing, credit and accounting-policy treatment | Out of scope |
| MRR / ARR | Normalised recurring contract value, excluding one-time items and applying subscription state rules | Unavailable until subscription schedule model is validated |

A credit note and a refund may refer to the same commercial event. They must be displayed separately and must not both reduce cash collected. Pending refunds do not reduce net cash collected. Out-of-order adjustments without an existing verified invoice row remain unassigned, consistent with G13.2.

## 5. Campaign attribution models

G14 starts with two transparent, deterministic models:

- **First touch:** earliest eligible, consent-compliant touchpoint before the verified conversion reference.
- **Last touch:** latest eligible, consent-compliant touchpoint before the verified conversion reference.

Tie-breaking must be stable (occurred_at, then immutable touchpoint ID). Missing source or medium is unknown, not direct. A lead with only its creation touchpoint resolves to that event for both models.

The report must show the model name, attribution window, eligible touchpoint count, excluded count and data freshness. Multi-touch weighting, view-through attribution and probabilistic identity stitching are explicitly deferred.

## 6. KPI eligibility and formulas

A KPI is emitted only when its required inputs pass validation.

| KPI | Formula | Minimum evidence |
|---|---|---|
| Lead volume | Count of unique organisation-scoped leads | Deduplicated lead IDs |
| Qualified lead volume | Count of leads in qualified state | Current lifecycle state; label as snapshot |
| Paid customer count | Distinct verified paying organisations or subscriptions, according to the declared denominator | Verified billing mapping and explicit counting unit |
| Campaign-attributed paid customers | Distinct eligible paying entities assigned under selected model | Verified attribution reference and invoice/subscription mapping |
| CAC | Eligible acquisition spend ÷ new paying customers in the same cohort/window | Verified spend, verified new-customer denominator, currency match |
| Attributed net cash | Gross paid invoice amount minus succeeded cash refunds for attributed entities, same currency | Verified revenue ledger and eligible attribution join |
| Campaign ROI | (Attributed net cash − eligible spend) ÷ eligible spend | Complete spend and revenue coverage; currency and period alignment |

Do not report CAC when the denominator is zero or unknown. Do not report ROI when spend is missing, partial, in a different currency, or not aligned to the attribution window. Do not label lead counts as conversions.

## 7. Metric quality states

Every metric response must include one of these states:

- verified — source and join rules passed; required coverage is complete.
- provisional — data exists but coverage or freshness is incomplete; the UI must show the limitation and must not use the value for ROI/CAC decisions.
- unavailable — required source, join, consent or mapping is absent; return a reason code, not a fabricated zero.

Each aggregate must include org_id scoping, period start/end, timezone convention, currency (where monetary), source systems, generated timestamp, freshness timestamp and metric definition version.

## 8. Proposed data additions (only after ADR and migration review)

Do not add a generic event lake or duplicate the Stripe ledger. If implementation requires persistence, prefer narrowly scoped records:

- growth_attribution_refs: opaque reference, org_id, campaign/touchpoint reference, product reference, created/expiry timestamps and lifecycle state.
- growth_attribution_conversions: verified billing object reference, attribution reference, conversion type, model/version and resolved timestamp.
- growth_spend_imports: provider, account reference, period, currency, amount minor units, source record ID, import timestamp and validation state.
- growth_metric_snapshots: immutable metric definition version, period, currency, quality state, source watermarks and aggregate payload.

All organisation-owned relationships require tenant-aware foreign keys or equivalent server-side ownership checks. Raw provider payloads, access tokens and unnecessary customer PII must not be stored. Any new migration must include organisation deletion/purge handling and tenant-isolation tests.

## 9. API contract (proposed)

- GET /v1/growth/attribution/summary?from=&to=&model=first_touch|last_touch
- GET /v1/growth/attribution/campaigns/:id
- GET /v1/growth/revenue/summary?from=&to=&currency=
- GET /v1/growth/metrics/definitions
- GET /v1/growth/metrics/quality

Responses must expose metric state, definition version, currency, period, source freshness and reason codes. No endpoint may accept a caller-supplied organisation identifier as authority.

## 10. Delivery sequence

### G14.0 — Contract and ADR
- Review this document against G13.1/G13.2 schema and the existing lead/touchpoint model.
- Approve identity, consent, retention and deletion semantics.
- Confirm the exact Stripe invoice/subscription reference available to the server.

### G14.1 — Verified attribution reference
- Implement server-created opaque references and organisation-scoped persistence.
- Bind references only to trusted first-party campaign/touchpoint context.
- Add replay protection, expiry and audit events.
- Test cross-organisation isolation and forged browser input rejection.

### G14.2 — Revenue reconciliation read model
- Reconcile paid invoices with succeeded refunds without double-counting credit notes.
- Preserve currency partitions and source watermarks.
- Add deterministic, immutable aggregate tests for duplicate and out-of-order webhooks.

### G14.3 — Campaign attribution read model
- Implement first-touch and last-touch from eligible touchpoints.
- Join only through the verified attribution reference.
- Return unknown/unavailable states where a join cannot be proven.

### G14.4 — Spend ingestion and KPI eligibility
- Add read-only imports from approved ad/channel billing sources.
- Validate spend coverage, currency and period alignment.
- Enable CAC/ROI only when all required evidence is complete.

## 11. Acceptance criteria

- No invoice is attributed by email, IP, timestamp proximity or model inference.
- No tenant is resolved from browser input or unverified provider metadata.
- Refunds reduce net cash only when succeeded.
- Credit notes remain separate unless a verified cash movement is represented by a refund.
- Currency totals are never combined.
- CAC and ROI are unavailable when their required inputs are incomplete.
- Every metric is reproducible from immutable source references and a versioned definition.
- Cross-organisation tests prove no revenue, spend, lead or attribution leakage.
- No migration is applied and no production provider configuration is changed as part of this design-only milestone.

## 12. Relationship to existing Growth milestones

G14 depends on the review/merge sequence for G10 Integration Hub, G11 Workflow Runtime, G12 Autonomous Growth Intelligence, G13.1 Revenue Intelligence and G13.2 Revenue Adjustments. The earlier G7–G9 product profile, customer intelligence, strategy, experimentation, content revision and reporting work must also be merged in their documented dependency order.

This document does not supersede docs/growth/marketing-engine.md; it adds the missing measurement contract needed before campaign-level financial KPIs can be trusted.
