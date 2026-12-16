# Central billing rollout and operations runbook

This runbook covers the rollout of ADR-0021 and PR #224. It is an operator checklist, not evidence that every product has completed its application-side integration. Core owns checkout, Stripe subscriptions and the canonical entitlement record; each product remains responsible for enforcing its own limits.

## Current architecture

1. Customers buy, change or cancel product plans in NEXORA Console.
2. Stripe webhooks update the Core subscription read model.
3. Core pushes changes to configured product endpoints and periodically reconciles known entitlements.
4. Product applications must authenticate Core updates, reject stale updates and enforce the received plan locally.
5. A product that misses a push must recover through its authenticated pull/reconciliation path.

A successful checkout is not proof of access enforcement. Validate the entire chain from Stripe test event through Core persistence to the product's effective limits.

## Product integration matrix

The names below are environment-variable names, not values. Never put their values in GitHub issues, logs, screenshots or this runbook.

| Product             | Core sync secret                                       | Push URL configuration                          | Default push target                                        | Integration note                                                               |
| ---                 | ---                                                    | ---                                             | ---                                                        | ---                                                                            |
| Sentinel / Linegist | `SENTINEL_SYNC_SECRET` (legacy `LINEGIST_SYNC_SECRET`) | `SENTINEL_SYNC_URL` (or `LINEGIST_URL`)         | `https://linegist.onenexora.com/api/internal/org-plan`     | Legacy Linegist naming is retained.                                            |
| CSPM                | `CSPM_SYNC_SECRET`                                     | `CSPM_SYNC_URL`                                 | None                                                       | Configure explicit HTTPS push target or implement pull.                        |
| Gateway             | `GATEWAY_SYNC_SECRET`                                  | `GATEWAY_SYNC_URL`                              | None                                                       | Configure explicit HTTPS push target or implement pull.                        |
| Vigilo              | `VIGILO_SYNC_SECRET` (legacy `NEXORA_SYNC_SECRET`)     | `VIGILO_SYNC_URL` (legacy `VIGILO_API_URL`)     | `https://vigilo-api.onenexora.com/v1/internal/org-plan`    | Keep legacy aliases until all consumers are migrated.                          |
| NeuraWall           | `NEURAWALL_SYNC_SECRET`                                | `NEURAWALL_SYNC_URL`                            | None                                                       | Self-hosted; normally pulls using its organisation-linked credential.          |
| CodeReviewer        | `CODEREVIEWER_SYNC_SECRET`                             | `CODEREVIEWER_SYNC_URL` (or `CODEREVIEWER_URL`) | `https://codereviewer.onenexora.com/api/internal/org-plan` | Confirm the app endpoint and stale-update protection.                          |
| OmniFlow            | `OMNIFLOW_SYNC_SECRET`                                 | `OMNIFLOW_SYNC_URL` (or `OMNIFLOW_URL`)         | `https://omniflow.onenexora.com/api/internal/org-plan`     | Confirm the app endpoint and stale-update protection.                          |
| AUREX               | `AUREX_SYNC_SECRET`                                    | `AUREX_SYNC_URL` (or `AUREX_URL`)               | `https://aurex.onenexora.com/api/internal/org-plan`        | Confirm Community, Pro, Quant, Business and Enterprise mapping.                |
| Prism               | `PRISM_SYNC_SECRET`                                    | `PRISM_SYNC_URL`                                | None                                                       | Self-hosted; normally pulls through the organisation-linked Prism integration. |

For push, the generic module resolves `<PRODUCT>_SYNC_URL` before the product default. In production, configured push URLs must use HTTPS. A missing secret disables that product's push and signed Core pull endpoint; it does not mean the product has successfully integrated.

## Stripe price configuration

Core reads Stripe Price IDs from the API/Console environment. Configure only IDs that exist in the intended Stripe account and mode.

| Product      | Monthly Price ID variables                                        | Annual Price ID variables           |
| ---          | ---                                                               | ---                                 |
| Sentinel     | `STRIPE_PRICE_ID_SENTINEL_STARTER`, `_PRO`, `_BUSINESS`, `_SCALE` | Same suffixes with `_YEARLY`        |
| CSPM         | `STRIPE_PRICE_ID_CSPM_STARTER`, `_PRO`, `_BUSINESS`, `_SCALE`     | Same suffixes with `_YEARLY`        |
| Gateway      | `STRIPE_PRICE_ID_GATEWAY_STARTER`, `_PRO`, `_BUSINESS`, `_SCALE`  | Same suffixes with `_YEARLY`        |
| Vigilo       | `STRIPE_PRICE_ID_VIGILO_PRO`                                      | `STRIPE_PRICE_ID_VIGILO_PRO_YEARLY` |
| NeuraWall    | `STRIPE_PRICE_ID_NEURAWALL_PRO`, `_BUSINESS`, `_ENTERPRISE`       | Same suffixes with `_YEARLY`        |
| CodeReviewer | `STRIPE_PRICE_ID_CODEREVIEWER_PRO`, `_TEAM`                       | Not offered                         |
| OmniFlow     | `STRIPE_PRICE_ID_OMNIFLOW_PRO`, `_TEAM`                           | Not offered                         |
| AUREX        | `STRIPE_PRICE_ID_AUREX_PRO`, `_BUSINESS`                          | Not offered                         |
| Prism        | `STRIPE_PRICE_ID_PRISM_PRO`, `_BUSINESS`                          | Same suffixes with `_YEARLY`        |

AUREX Quant and Enterprise are contact-sales plans and intentionally have no self-serve Stripe Price ID. Free/Community tiers also have no Price ID. Monthly-only products must not be given annual checkout prices.

Also verify the Stripe Customer Portal configuration includes the intended recurring prices and permits only the desired plan changes. Bundle coupons are optional and must match the configured Core bundle discount policy.

## Safe rollout sequence

### 1. Preflight (read-only)

- Confirm `main` contains PR #224 and the subscription schema correction from PR #225.
- Confirm the current API and Console deployment versions and database migration journal.
- In the secret manager / production environment, verify presence (not values) of required Stripe, Clerk, database and product sync variables.
- Compare configured Stripe Price IDs against the correct Stripe account and mode.
- Confirm every product endpoint is reachable from the Core network and has a documented owner.
- Confirm database backups are recent and a restore rehearsal has succeeded.

### 2. Test-mode validation

Where a separate Stripe test-mode environment is available, use synthetic organisations and test prices. Do not use live customer subscriptions for validation.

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

This step requires an explicit owner-approved change window:
- add only the approved Price IDs and per-product sync secrets/URLs to the production secret store;
- configure Stripe Customer Portal prices and approved cancellation/change behaviour;
- deploy Core API and Console through the normal deployment procedure;
- enable one product integration at a time;
- run a controlled synthetic or owner-approved low-risk transaction only if live billing validation is explicitly authorised;
- inspect sanitized audit events and the product's effective entitlement;
- proceed to the next product only after the previous one passes.

Do not paste secret values into terminal transcripts. Do not expose HMAC headers, Stripe keys, customer identifiers or full webhook payloads in logs.

### 4. Rollback

- Disable only the affected product's sync by removing/withholding its sync secret in the secret manager, then deploy through the normal approved process.
- Keep Core subscription records intact; do not delete subscriptions to roll back an app integration.
- If the issue is incorrect plan enforcement, the product should fail closed to its documented Free/Community tier while preserving account data.
- If checkout configuration is wrong, disable the affected price in Console/Stripe configuration; do not cancel customer subscriptions as a troubleshooting shortcut.
- Record the incident, affected product, time window and remediation in the audit trail.

## Monitoring and operational signals

Track, per product:
- push attempts, successes, failures and skipped/unwired status;
- reconciliation duration, organisations processed and failed count;
- age of the last successful push/pull;
- webhook signature failures and webhook processing latency;
- entitlement update lag (Core `as_of` versus product-applied timestamp);
- counts of active, trialing, past_due, canceled, suspended and complimentary entitlements.

Alert on sustained push failures, no successful reconciliation, missing product configuration in an enabled rollout, and a product reporting an older applied entitlement than Core. Do not alert on raw organisation IDs or include them in notification payloads.

## Known deployment boundary

PR #224 centralises the Core catalogue, checkout and entitlement distribution. It explicitly does not complete the application-side migration for every independent product repository. Each product must implement and validate its receiver or pull client before its sync secret is enabled. The runbook does not assert that all nine product integrations are live.

## Sign-off record

| Product             | Receiver/pull tested | Entitlement enforcement tested | Rollback tested | Owner/date |
| ---                 | ---                  | ---                            | ---             | ---        |
| Sentinel / Linegist | [ ]                  | [ ]                            | [ ]             |            |
| CSPM                | [ ]                  | [ ]                            | [ ]             |            |
| Gateway             | [ ]                  | [ ]                            | [ ]             |            |
| Vigilo              | [ ]                  | [ ]                            | [ ]             |            |
| NeuraWall           | [ ]                  | [ ]                            | [ ]             |            |
| CodeReviewer        | [ ]                  | [ ]                            | [ ]             |            |
| OmniFlow            | [ ]                  | [ ]                            | [ ]             |            |
| AUREX               | [ ]                  | [ ]                            | [ ]             |            |
| Prism               | [ ]                  | [ ]                            | [ ]             |            |
