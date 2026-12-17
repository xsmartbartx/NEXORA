# ADR-0022: Identity, tenancy and authorization boundaries

- Status: Proposed
- Date: 2026-12-16
- Owners: NEXORA Platform
- Related: ADR-0014, ADR-0018, ADR-0021

## Context

NEXORA operates multiple products with shared account and organisation concepts. The repository currently centralises the identity-provider boundary in `@nexora/auth`, uses Clerk for sessions and organisation membership, and stores Clerk organisation and user identifiers as tenant references in PostgreSQL. The database does not own a parallel copy of Clerk's user or organisation directory.

The platform needs consistent authorization across Console, API and independently deployed products without creating a second, eventually inconsistent identity system. Billing entitlements and staff product suspensions are separate controls and must not be confused with user roles.

## Decision

Clerk remains the source of truth for human identities, authentication sessions, organisation membership and organisation roles. `@nexora/auth` remains the only supported application boundary to Clerk. Product applications must not import Clerk server SDKs directly.

PostgreSQL stores application-owned resources and references to Clerk identifiers. It does not create shadow user or organisation records merely to reproduce the identity provider's directory. Any future local membership projection must be explicitly justified by query, availability or audit requirements and must be treated as a cache, not an authorization authority.

Authorization is evaluated server-side for every protected operation. A request's organisation identifier is accepted only from a verified server session or from a separately authenticated machine credential whose scope is checked by the API. Browser-supplied organisation identifiers, product slugs, role names or plan names are never sufficient evidence of permission.

Human authorization and product entitlements are independent gates. A user must have the required organisation role or resource permission, and the organisation must have an active entitlement for the requested product and capability. A staff suspension is an additional deny gate. No billing webhook, client state or product UI can grant a human role.

## Required invariants

1. **Provider boundary:** application code imports `auth`, `currentUser`, `clerkClient`, `requireAuth` and `requireOrg` only from `@nexora/auth/server` or its public client entry point.
2. **Server-side tenant context:** API handlers derive the active organisation from a verified session or validated API key. They do not trust a body, query string or arbitrary header for tenant selection.
3. **Resource scoping:** every tenant-owned read, update and delete includes the authenticated organisation in its database predicate. UUID unpredictability is not an authorization control.
4. **Role checks:** sensitive actions require explicit server-side role or capability checks. Hiding a button is not authorization.
5. **Machine credentials:** API keys are stored as hashes, scoped to explicit capabilities and organisation-bound. Revocation is checked on every authenticated request or through a cache with a documented, bounded revocation delay.
6. **Entitlement separation:** role authorization, product subscription entitlement and staff suspension are evaluated independently. A paid plan never grants organisation ownership or staff privileges.
7. **Webhook trust:** identity-provider webhooks are accepted only after signature verification. Event handlers are idempotent and do not accept user-supplied claims as a substitute for provider events.
8. **Auditability:** role, membership, API-key, organisation-security and staff suspension changes emit minimal audit events. Events exclude credentials, session tokens and unnecessary personal data.
9. **Deletion and retention:** provider deletion events trigger the documented tenant/user data lifecycle. Retention and legal holds are handled by explicit policy, not by silently retaining shadow identity records.
10. **Failure behaviour:** if identity configuration or provider verification is unavailable, protected operations fail closed. Public health endpoints remain separate from authenticated application data.

## Authorization model

Use the following order for a protected product operation:

1. Authenticate the human session or machine credential.
2. Resolve the organisation from the verified identity context.
3. Verify that the principal belongs to that organisation and has the required role or capability.
4. Resolve the product and capability from the server-side registry.
5. Check the organisation's current product entitlement and applicable limits.
6. Check staff suspension and other platform-level deny controls.
7. Scope the database operation to the resolved organisation.
8. Emit a minimal audit event for sensitive operations.

A failure at any step denies the operation. Do not silently fall back to another organisation or infer a tenant from email address, domain, Stripe metadata or a browser-provided identifier.

## Implementation plan

### Phase 1: inventory and policy

Inventory every API route, server action and background worker that reads or writes tenant-owned data. Record its principal type, organisation source, required role/capability, entitlement check and audit behaviour. Prioritise routes that mutate billing, API keys, organisation settings, product configuration or customer data.

### Phase 2: shared authorization primitives

Extend `@nexora/auth` with narrowly scoped, tested helpers for verified organisation context and role/capability assertions. Keep provider-specific types behind the package boundary. Helpers must make the organisation context explicit in their return type and must not accept an untrusted organisation ID as proof of membership.

### Phase 3: API and product adoption

Migrate routes incrementally. Add negative tests proving that a principal from organisation A cannot read or mutate organisation B resources, that missing roles are denied, and that an active plan cannot bypass a staff suspension. Keep existing API-key scope semantics and test revocation behaviour.

### Phase 4: audit and operations

Add audit coverage for role and membership changes, API-key lifecycle and sensitive organisation settings. Document emergency access, provider outage behaviour, account recovery and tenant deletion. Run the tests in CI before enabling new enforcement in production.

## Security and privacy requirements

Do not log session tokens, API keys, webhook signing secrets, full authentication headers or full identity-provider payloads. Avoid copying email addresses or profile fields into application tables unless a concrete product requirement and retention policy justify it.

Do not expose whether another organisation or user exists. Use consistent not-found or forbidden behaviour appropriate to the endpoint's disclosure model. Rate-limit authentication-sensitive and organisation-discovery endpoints.

## Consequences

The identity provider remains replaceable because provider-specific code is contained in one package. The platform avoids a second directory that could drift from Clerk. Every product still has to adopt the shared authorization contract; merging this ADR does not prove that every route or independent product has been audited.

The principal cost is disciplined server-side checks and tests across the route surface. This is intentional: central identity does not mean central authorization is automatically complete.

## Acceptance criteria

- A route inventory exists for all tenant-scoped API handlers and background workers.
- Shared auth helpers have unit tests for unauthenticated, no-organisation, wrong-organisation and insufficient-role cases.
- Cross-tenant negative tests cover representative read and write operations.
- API-key scope and revocation tests pass.
- Billing entitlement and staff suspension checks remain separate from human role checks.
- Audit events cover sensitive identity and access changes without storing secrets.
- No production rollout occurs until CI passes and the change has an owner-approved deployment plan.
