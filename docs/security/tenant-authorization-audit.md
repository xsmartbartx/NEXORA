# Tenant authorization audit — initial repository review

- Review date: 2026-12-16
- Reviewed ref: main at `5f04db4d2370d80c1bf6221e62acb24f2671a493`
- Status: preliminary static review; not a penetration test or complete route certification.

## Existing controls observed

The shared auth package exposes `requireAuth` and `requireOrg`. The latter derives the active organisation from the Clerk server session and redirects when no organisation is selected.

The Console overview, usage, API-key, product, security and Growth Engine pages use `requireOrg` in the server component path. Sentinel, CSPM and Gateway app entry pages also use it. Their server actions contain separate organisation-context checks in the paths reviewed.

The API-key management actions derive the organisation from `requireOrg` and filter API-key queries by that organisation. Product entitlement endpoints for NeuraWall and Prism authenticate an API key, require the relevant product-link scope and read entitlement using the organisation attached to the authenticated key.

The Clerk webhook verifies its signature before processing user or organisation deletion events. The database schema documents Clerk user and organisation identifiers as references rather than maintaining a shadow directory.

## Risks and verification gaps

A protected page does not automatically protect its server actions, route handlers or background jobs. Each mutation and data access path must independently establish a trusted principal and tenant context.

The current shared `requireOrg` helper establishes an authenticated organisation context but does not itself enforce an organisation role. Role-sensitive actions therefore need explicit server-side checks. PR #235 proposes an additive `requireOrgRole` helper; it must pass CI and be adopted deliberately.

Static search results are not a complete route inventory. Search must be supplemented by enumerating every route handler, server action, worker and internal endpoint. Each must be classified by principal type and tenant source.

No conclusion is made here that every database query is tenant-safe. Query predicates, joins, update and delete conditions, API-key scopes, webhook idempotency and background-worker tenant discovery require file-by-file review and negative tests.

## Required audit procedure

For every protected operation, record the route or action, principal type, authentication method, trusted organisation source, required role or API-key scope, entitlement gate, suspension gate, database tenant predicate, audit event and negative test.

Add cross-tenant tests proving that an identity or API key belonging to organisation A cannot read, update or delete organisation B resources. Include missing organisation, missing role, revoked key, insufficient scope, suspended product and missing entitlement cases.

Review all server actions independently of their page components. Review internal endpoints independently of their caller assumptions. Review background jobs for tenant discovery derived from trusted database state rather than request input.

## Acceptance and release gate

The audit is complete only when all tenant-scoped routes, actions and workers have an owner and a recorded review result. All high-risk findings must have a regression test. The complete CI suite must pass before production rollout.

This document is an initial inventory of controls and gaps, not a claim that the platform has passed a security audit. No production permissions or data were changed during this review.
