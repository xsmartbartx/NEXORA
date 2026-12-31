# Central billing rollout and operations runbook

This runbook describes the operational rollout of the central billing implementation. It is not evidence that every independent product has completed its application-side integration. Core owns checkout, Stripe subscriptions and the canonical entitlement record. Each product remains responsible for enforcing its own limits.

## Architecture

Customers purchase or change plans in NEXORA Console. Stripe webhooks update the Core subscription read model. Core sends updates to configured product endpoints and periodically reconciles known entitlements. Product applications must authenticate updates, reject stale updates and enforce the received plan locally. A product that misses a push must recover through its authenticated pull or reconciliation path.

A successful checkout does not prove access enforcement. Validate the complete chain from a Stripe test event through Core persistence to the product's effective limits.

## Product configuration

The following are variable names, not secret values. Never put their values in GitHub issues, logs, screenshots or this runbook.

Sentinel / Linegist uses `SENTINEL_SYNC_SECRET` and `SENTINEL_SYNC_URL`. Legacy aliases are `LINEGIST_SYNC_SECRET` and `LINEGIST_URL`. The current default target is `https://linegist.onenexora.com/api/internal/org-plan`.

CSPM uses `CSPM_SYNC_SECRET` and `CSPM_SYNC_URL`. Gateway uses `GATEWAY_SYNC_SECRET` and `GATEWAY_SYNC_URL`. Neither has a default push target; configure an explicit HTTPS endpoint or implement the authenticated pull path.

Vigilo uses `VIGILO_SYNC_SECRET` and `VIGILO_SYNC_URL`. Legacy aliases are `NEXORA_SYNC_SECRET` and `VIGILO_API_URL`. Its default target is `https://vigilo-api.onenexora.com/v1/internal/org-plan`.

NeuraWall uses `NEURAWALL_SYNC_SECRET` and `NEURAWALL_SYNC_URL`. Self-hosted installations normally use the organisation-linked pull integration.

CodeReviewer uses `CODEREVIEWER_SYNC_SECRET` and `CODEREVIEWER_SYNC_URL`. Its legacy URL alias is `CODEREVIEWER_URL`. Its default target is `https://codereviewer.onenexora.com/api/internal/org-plan`.

OmniFlow uses `OMNIFLOW_SYNC_SECRET` and `OMNIFLOW_SYNC_URL`. Its legacy URL alias is `OMNIFLOW_URL`. Its default target is `https://omniflow.onenexora.com/api/internal/org-plan`.

AUREX uses `AUREX_SYNC_SECRET` and `AUREX_SYNC_URL`. Its legacy URL alias is `AUREX_URL`. Its default target is `https://aurex.onenexora.com/api/internal/org-plan`. The Community, Pro, Quant, Business and Enterprise mapping was confirmed on 2026-12-31.

Prism uses `PRISM_SYNC_SECRET` and `PRISM_SYNC_URL`. Self-hosted installations normally use the organisation-linked pull integration.

The generic push module resolves `<PRODUCT>_SYNC_URL` before the product default. Production push URLs must use HTTPS. A missing secret disables that product's push and signed Core pull endpoint. It does not mean the product has successfully integrated.

In production, `infrastructure/docker/docker-compose.prod.yml` decides which of these names reach Core. For Vigilo it passes `NEXORA_SYNC_SECRET` and `VIGILO_API_URL`, not the `VIGILO_SYNC_*` names. Of the `_SYNC_URL` names it passes only `CSPM_SYNC_URL` and `GATEWAY_SYNC_URL`; Linegist, CodeReviewer, OmniFlow and AUREX take their `_URL` alias. A name that is not in that file has no effect in production, even when it is in `.env.prod`.

Console sells a product only when its plan can be delivered: the product's secret is set, or the app reads its plan with an API key (NeuraWall and Prism). For any other product Billing shows a contact link instead of checkout.

## Stripe price configuration

Core reads Stripe Price IDs from the API and Console environment. Configure only IDs that exist in the intended Stripe account and mode.

Sentinel monthly variables are `STRIPE_PRICE_ID_SENTINEL_STARTER`, `STRIPE_PRICE_ID_SENTINEL_PRO`, `STRIPE_PRICE_ID_SENTINEL_BUSINESS` and `STRIPE_PRICE_ID_SENTINEL_SCALE`. Annual variants append `_YEARLY` to each complete variable name.

CSPM monthly variables are `STRIPE_PRICE_ID_CSPM_STARTER`, `STRIPE_PRICE_ID_CSPM_PRO`, `STRIPE_PRICE_ID_CSPM_BUSINESS` and `STRIPE_PRICE_ID_CSPM_SCALE`. Annual variants append `_YEARLY`.

Gateway monthly variables are `STRIPE_PRICE_ID_GATEWAY_STARTER`, `STRIPE_PRICE_ID_GATEWAY_PRO`, `STRIPE_PRICE_ID_GATEWAY_BUSINESS` and `STRIPE_PRICE_ID_GATEWAY_SCALE`. Annual variants append `_YEARLY`.

Vigilo uses `STRIPE_PRICE_ID_VIGILO_PRO` and `STRIPE_PRICE_ID_VIGILO_PRO_YEARLY`.

NeuraWall uses `STRIPE_PRICE_ID_NEURAWALL_PRO`, `STRIPE_PRICE_ID_NEURAWALL_BUSINESS` and `STRIPE_PRICE_ID_NEURAWALL_ENTERPRISE`. Annual variants append `_YEARLY`.

CodeReviewer uses `STRIPE_PRICE_ID_CODEREVIEWER_PRO` and `STRIPE_PRICE_ID_CODEREVIEWER_TEAM`. Annual variants append `_YEARLY`.

OmniFlow uses `STRIPE_PRICE_ID_OMNIFLOW_PRO` and `STRIPE_PRICE_ID_OMNIFLOW_TEAM`. It is sold monthly only.

AUREX uses `STRIPE_PRICE_ID_AUREX_PRO` and `STRIPE_PRICE_ID_AUREX_BUSINESS`. Both are sold monthly only. Quant and Enterprise are contact-sales plans and intentionally have no self-serve Price ID.

Prism uses `STRIPE_PRICE_ID_PRISM_PRO` and `STRIPE_PRICE_ID_PRISM_BUSINESS`. Annual variants append `_YEARLY`.

Free and Community tiers have no Price ID. Monthly-only products must not be given annual checkout prices. Verify that Stripe Customer Portal includes only intended recurring prices and approved plan changes. Bundle coupons are optional and must match the configured Core discount policy.

## Rollout procedure

First perform a read-only preflight. Confirm that the deployed API and Console versions contain the intended billing implementation. Confirm the database migration journal, the presence (not values) of required Stripe, Clerk, database and product-sync variables, the Stripe account and mode for each Price ID, product endpoint ownership and network reachability. Confirm that database backups are recent and a restore rehearsal has succeeded.

Next use a separate Stripe test-mode environment with synthetic organisations and test prices. For each product, create or update a test subscription and deliver the relevant webhook. Verify one Core subscription row per organisation and product. Verify that a bundle subscription can map to multiple product rows sharing one Stripe subscription ID. Verify the product's effective plan and limits. Replay the webhook to confirm idempotency. Send an older `as_of` update and confirm that it cannot downgrade newer state. Stop the test receiver, reconcile after recovery and confirm convergence. Test cancellation, payment failure, trialing, complimentary access and product suspension.

For pull integrations, verify HMAC timestamp freshness, signature validation, no-store responses, organisation scoping and safe behaviour when the product is not configured.

Production enablement requires an owner-approved change window. Add only approved Price IDs and per-product sync secrets and URLs to the production secret store. Configure Stripe Customer Portal prices and approved cancellation behaviour. Deploy Core API and Console through the normal deployment procedure. Enable one product integration at a time. Proceed only after the previous product passes its checks. A live transaction is permitted only when explicitly authorised.

Never paste secret values into terminal transcripts. Do not expose HMAC headers, Stripe keys, customer identifiers or full webhook payloads in logs.

## Rollback

Disable only the affected product's sync by withholding its sync secret in the secret manager, then deploy through the normal approved process. Keep Core subscription records intact. Do not delete subscriptions to roll back an app integration.

If plan enforcement is incorrect, the product should fail closed to its documented Free or Community tier while preserving account data. If checkout configuration is wrong, disable the affected price in Console or Stripe configuration. Do not cancel customer subscriptions as a troubleshooting shortcut.

Record the incident, affected product, time window and remediation in the audit trail.

## Monitoring

Track push attempts, successes, failures and skipped or unwired status for each product. Track reconciliation duration, organisations processed, failed count and age of the last successful push or pull. Track webhook signature failures, webhook processing latency and entitlement update lag between Core `as_of` and the product-applied timestamp. Track counts of active, trialing, past_due, canceled, suspended and complimentary entitlements.

Alert on sustained push failures, missing successful reconciliation, missing configuration for an enabled product and a product reporting an older entitlement than Core. Do not include raw organisation IDs in notification payloads.

## Deployment boundary

Central billing in Core does not complete the application-side migration for every independent product repository. Each product must implement and validate its receiver or pull client before its sync secret is enabled. This runbook does not assert that all nine product integrations are live.

## Product sign-off

Before enabling production sync, record the responsible owner and date after verifying the receiver or pull path, entitlement enforcement and rollback for Sentinel / Linegist, CSPM, Gateway, Vigilo, NeuraWall, CodeReviewer, OmniFlow, AUREX and Prism.

AUREX: enabled in production on 2026-12-31, approved by the owner. The Community, Pro, Quant, Business and Enterprise mapping is confirmed one to one. Verified: AUREX reads the plans from Core, a push from Core succeeded, Console has both Price IDs and lists AUREX as deliverable, and the public pricing page sends Pro and Business buyers to Console. Not verified yet: a live purchase and cancellation, and plan enforcement in a workspace linked to an organisation.
