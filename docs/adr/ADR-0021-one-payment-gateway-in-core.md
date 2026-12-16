# ADR-0021: One payment gateway, in Core

Status: accepted, 2026-12-16. Supersedes the parts of ADR-0014 and ADR-0015 that let Vigilo,
NeuraWall and CodeReviewer keep their own checkout for customers not billed through Core.

## Context

Every product sold its plans through the same Stripe account, but from different places: Console
for Sentinel (Linegist), CSPM and Gateway, and each app's own checkout, portal and webhook for
Vigilo, NeuraWall, CodeReviewer, OmniFlow, AUREX and Linegist. Core told only Vigilo and
CodeReviewer about the plans it sold, and only when a Stripe webhook arrived, so an organisation
granted its plan without paying (`NEXORA_COMPLIMENTARY_ORG_IDS`) stayed on Free in those apps.
A customer had up to nine places to pay, cancel and read invoices.

## Decision

1. **Console is the only place to buy, change or cancel a plan of any product**, through Core's
   one Stripe checkout, portal and webhook. Every product's plans are in Core's catalog
   (`packages/billing/src/plans.ts`), OmniFlow, AUREX and Prism included. A plan sold through
   sales (AUREX Quant and Enterprise) is in the catalog with no price and shows "Contact sales".
2. **Apps enforce, Core decides.** Each app keeps its own limits and enforcement and takes the plan
   from Core. It has no Stripe key, checkout, portal or webhook of its own.
3. **One plan rule** (`packages/billing/src/entitlement.ts`): a suspended product is free; a
   complimentary organisation has the top plan; otherwise only an `active` or `trialing`
   subscription is paid. On the wire the free tier is `community` for NeuraWall, AUREX and Prism.
4. **Push and pull, one secret per product** (`packages/billing/src/product-sync.ts`):
   - Core pushes `{clerk_org_id, product, plan_id, as_of, current_period_end, complimentary}` to
     the app's `org-plan` endpoint after each Stripe webhook, and pushes every known organisation
     on a schedule (`PLAN_RECONCILE_INTERVAL_MINUTES`, default 6 hours, first run a minute after
     the API starts), so a complimentary organisation reaches every app without a payment.
   - An app pulls `GET /v1/internal/entitlements/:product[?org=…]` on its own schedule, so a push it
     missed while down heals by itself.
   - Both are signed `HMAC-SHA256(secret, "<timestamp>.<message>")`: the message is the JSON body
     for a push and `GET <path and query>` for a pull. Each app has its own secret
     (`<PRODUCT>_SYNC_SECRET` in Core, `NEXORA_SYNC_SECRET` in the app), so one can be rotated or
     switched off alone.
5. **Self-hosted products pull with an API key.** Core cannot reach a customer's server, so a
   NeuraWall installation or Prism instance links to an organisation with a scoped API key
   (`neurawall:link`, `prism:link`) and reads `/v1/entitlements/neurawall` or
   `/v1/entitlements/prism`. Unlinked, it runs on its free plan; there is no other way to pay for it.

## Consequences

- An organisation pays, cancels and reads invoices in one place; complimentary plans reach every app.
- Each app's own Stripe code and its Stripe webhook endpoint are removed in that app's repository;
  the endpoints in the Stripe dashboard are deleted by the owner after those changes ship.
- Prices that only an app sold before are archived in Stripe once nothing sells them.
- An app that is down still enforces the last plan it was told; the next push or pull corrects it.
