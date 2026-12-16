# Central billing rollout and operations runbook

This runbook covers ADR-0021 and the central billing implementation. It is an operator checklist, not evidence that every product has completed its application-side integration. Core owns checkout, Stripe subscriptions and the canonical entitlement record. Each product remains responsible for enforcing its own limits.

## Current architecture

1. Customers buy, change or cancel product plans in NEXORA Console.
2. Stripe webhooks update the Core subscription read model.
3. Core pushes changes to configured product endpoints and periodically reconciles known entitlements.
4. Product applications authenticate Core updates, reject stale updates and enforce the received plan locally.
5. A product that misses a push recovers through its authenticated pull or reconciliation path.

A successful checkout is not proof of access enforcement. Validate the entire chain from Stripe test event through Core persistence to the product's effective limits.

## Product integration matrix

The names below are environment-variable names, not values. Never put their values in GitHub issues, logs, screenshots or this runbook.

### Sentinel / Linegist
- Core secret: `SENTINEL_SYNC_SECRET` (legacy `LINEGIST_SYNC_SECRET`).
- Push URL: `SENTINEL_SYNC_URL` (or `LINEGIST_URL`).
- Default target: `https://linegist.onenexora.com/api/internal/org-plan`.
- Legacy Linegist naming is retained.

### CSPM
- Core secret: `CSPM_SYNC_SECRET`.
- Push URL: `CSPM_SYNC_URL`.
- No default target; configure an explicit HTTPS endpoint or implement pull.

### Gateway
- Core secret: `GATEWAY_SYNC_SECRET`.
- Push URL: `GATEWAY_SYNC_URL`.
- No default target; configure an explicit HTTPS endpoint or implement pull.

### Vigilo
- Core secret: `VIGILO_SYNC_SECRET` (legacy `NEXORA_SYNC_SECRET`).
- Push URL: `VIGILO_SYNC_URL` (legacy `VIGILO_API_URL`).
- Default target: `https://vigilo-api.onenexora.com/v1/internal/org-plan`.
- Keep legacy aliases until all consumers are migrated.

### NeuraWall
- Core secret: `NEURAWALL_SYNC_SECRET`.
- Push URL: `NEURAWALL_SYNC_URL`.
- No default target; self-hosted installations normally pull using their organisation-linked credential.

### CodeReviewer
- Core secret: `CODEREVIEWER_SYNC_SECRET`.
- Push URL: `CODEREVIEWER_SYNC_URL` (or `CODEREVIEWER_URL`).
- Default target: `https://codereviewer.onenexora.com/api/internal/org-plan`.
- Confirm the app endpoint and stale-update protection.

### OmniFlow
- Core secret: `OMNIFLOW_SYNC_SECRET`.
- Push URL: `OMNIFLOW_SYNC_URL` (or `OMNIFLOW_URL`).
- Default target: `https://omniflow.onenexora.com/api/internal/org-plan`.
- Confirm the app endpoint and stale-update protection.

### AUREX
- Core secret: `AUREX_SYNC_SECRET`.
- Push URL: `AUREX_SYNC_URL` (or `AUREX_URL`).
- Default target: `https://aurex.onenexora.com/api/internal/org-plan`.
- Confirm Community, Pro, Quant, Business and Enterprise mapping.

### Prism
- Core secret: `PRISM_SYNC_SECRET`.
- Push URL: `PRISM_SYNC_URL`.
- No default target; self-hosted Prism normally pulls through the organisation-linked integration.

For push, the generic module resolves `<PRODUCT>_SYNC_URL` before the product default. Production push URLs must use HTTPS. A missing secret disables that product's push and signed Core pull endpoint; it does not mean the product has successfully integrated.

## Stripe price configuration

Core reads Stripe Price IDs from the API and Console environment. Configure only IDs that exist in the intended Stripe account and mode.

- Sentinel monthly: `STRIPE_PRICE_ID_SENTINEL_STARTER`, `_PRO`, `_BUSINESS`, `_SCALE`; annual variants use the same suffixes with `_YEARLY`.
- CSPM monthly: `STRIPE_PRICE_ID_CSPM_STARTER`, `_PRO`, `_BUSINESS`, `_SCALE`; annual variants use the same suffixes with `_YEARLY`.
- Gateway monthly: `STRIPE_PRICE_ID_GATEWAY_STARTER`, `_PRO`, `_BUSINESS`, `_SCALE`; annual variants use the same suffixes with `_YEARLY`.
- Vigilo: `STRIPE_PRICE_ID_VIGILO_PRO` and `STRIPE_PRICE_ID_VIGILO_PRO_YEARLY`.
- NeuraWall monthly: `STRIPE_PRICE_ID_NEURAWALL_PRO`, `_BUSINESS`, `_ENTERPRISE`; annual variants use the same suffixes with `_YEARLY`.
- CodeReviewer: `STRIPE_PRICE_ID_CODEREVIEWER_PRO`, `_TEAM`; annual plans are not offered.
- OmniFlow: `STRIPE_PRICE_ID_OMNIFLOW_PRO`, `_TEAM`; annual plans are not offered.
- AUREX: `STRIPE_PRICE_ID_AUREX_PRO`, `_BUSINESS`; annual plans are not offered.
- Prism: `STRIPE_PRICE_ID_PRISM_PRO`, `_BUSINESS`; annual variants use the same suffixes with `_YEARLY`.

AUREX Quant and Enterprise are contact-sales plans and intentionally have no self-serve Stripe Price ID. Free and Community tiers also have no Price ID. Monthly-only products must not be given annual checkout prices.

Verify that Stripe Customer Portal includes the intended recurring prices and permits only approved plan changes. Bundle coupons are optional and must match the configured Core bundle discount policy.

## Safe rollout sequence

### 1. Preflight (read-only)

- Confirm `main` contains the central billing implementation and subscription schema correction.
- Confirm current API and Console deployment versions and the database migration journal.
- In the secret manager or production environment, verify presence (not values) of required Stripe, Clerk, database and product sync variables.
- Compare configured Stripe Price IDs against the correct Stripe account and mode.
- Confirm every product endpoint is reachable from the Core network and has a documented owner.
- Confirm database backups are recent and a restore rehearsal has succeeded.

### 2. Test-mode validation

Use a separate Stripe test-mode environment, synthetic organisations and test prices. Do not use live customer subscriptions for validation.

For each product:
- create or update a test subscription;
- deliver the relevant webhook and verify Core persisted one row per `(org_id, product)`;
- verify a bundle subscription can map to multiple product rows sharing one Stripe subscription ID;
- verify the product receives the expected plan and limits;
- replay the same webhook and confirm idempotency;
- send an older `as_of` update and confirm the product does not downgrade newer state;
- stop the test receiver, reconcile after recovery, and confirm convergence;
- test cancellation, payment failure, trialing, complimentary access and product suspension.

For pull integrations, verify HMAC timestamp freshness, signature validation, no-store responses, organisation scoping and safe behaviour when the product is not wired.

### 3. Controlled production enablement

This step requires an owner-approved change window:
- add only approved Price IDs and per-product sync secrets and URLs to the production secret store;
- configure Stripe Customer Portal prices and approved cancellation and change behaviour;
- deploy Core API and Console through the normal deployment procedure;
- enable one product integration at a time;
- run a controlled synthetic or owner-approved low-risk transaction only if live billing validation is explicitly authorised;
- inspect sanitised audit events and the product's effective entitlement;
- proceed to the next product only after the previous one passes.

Do not paste secret values into terminal transcripts. Do not expose HMAC headers, Stripe keys, customer identifiers or full webhook payloads in logs.

### 4. Rollback

- Disable only the affected product's sync by withholding its sync secret in the secret manager, then deploy through the normal approved process.
- Keep Core subscription records intact; do not delete subscriptions to roll back an app integration.
- If plan enforcement is incorrect, the product should fail closed to its documented Free or Community tier while preserving account data.
- If checkout configuration is wrong, disable the affected price in Console or Stripe configuration; do not cancel customer subscriptions as a troubleshooting shortcut.
- Record the incident, affected product, time window and remediation in the audit trail.

## Monitoring and operational signals

Track per product:
- push attempts, successes, failures and skipped or unwired status;
- reconciliation duration, organisations processed and failed count;
- age of the last successful push or pull;
- webhook signature failures and webhook processing latency;
- entitlement update lag (Core `as_of` versus product-applied timestamp);
- counts of active, trialing, past_due, canceled, suspended and complimentary entitlements.

Alert on sustained push failures, no successful reconciliation, missing product configuration in an enabled rollout, and a product reporting an older applied entitlement than Core. Do not alert on raw organisation IDs or include them in notification payloads.

## Known deployment boundary

Central billing in Core does not complete the application-side migration for every independent product repository. Each product must implement and validate its receiver or pull client before its sync secret is enabled. This runbook does not assert that all nine product integrations are live.

## Sign-off record

Complete this checklist separately for each product before enabling production sync:

- [ ] Sentinel / Linegist — receiver or pull tested.
- [ ] Sentinel / Linegist — entitlement enforcement and rollback tested.
- [ ] CSPM — receiver or pull tested; enforcement and rollback tested.
- [ ] Gateway — receiver or pull tested; enforcement and rollback tested.
- [ ] Vigilo — receiver or pull tested; enforcement and rollback tested.
- [ ] NeuraWall — receiver or pull tested; enforcement and rollback tested.
- [ ] CodeReviewer — receiver or pull tested; enforcement and rollback tested.
- [ ] OmniFlow — receiver or pull tested; enforcement and rollback tested.
- [ ] AUREX — receiver or pull tested; enforcement and rollback tested.
- [ ] Prism — receiver or pull tested; enforcement and rollback tested.

Record the responsible owner and date for every completed product sign-off.
