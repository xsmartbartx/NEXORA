# G14.1 — Verified Attribution References

**Status:** implementation foundation; review and CI required.  
**Milestone:** G14.1.  
**Scope:** create and revoke short-lived opaque references for an existing lead touchpoint.

## Implemented

- Separate analytics_consent_status, analytics_consent_at and analytics_consent_source fields on growth_leads. Existing marketing-message consent remains independent.
- Analytics consent defaults to unknown; only an explicit granted state with timestamp and evidence source can create a reference.
- growth_attribution_refs stores a SHA-256 token hash, organisation, lead, touchpoint, optional Product Registry slug, creator, expiry and revocation timestamp.
- A 256-bit random base64url token is returned once by the server-side service. The raw token is never written to PostgreSQL or audit metadata.
- References expire after 30 days. The TTL is a conservative implementation default and should be confirmed during product/privacy review before public checkout integration.
- Revocation is one-way. A database trigger prevents rebinding the token to another tenant, lead, touchpoint or product, or extending its expiry.
- Composite tenant-aware foreign keys bind the reference to the same organisation-owned lead and touchpoint. Deleting the lead/touchpoint cascades its reference.
- The service resolves orgId from the authenticated NEXORA session, checks lead/touchpoint ownership, validates optional product identity against Product Registry and applies an organisation rate limit.
- Audit events record reference creation/revocation without storing the token or lead contact fields.
- Unit tests cover token format, hash derivation, uniqueness and malformed token rejection.

## Deliberate boundaries

- No public intake endpoint or browser-supplied organisation identifier is introduced.
- No Stripe checkout, subscription metadata or webhook join is enabled in this milestone.
- No email, IP address, device fingerprint or timestamp-proximity matching is used.
- Marketing-message consent is not treated as analytics consent.
- Unknown or denied analytics consent blocks reference creation.
- This milestone does not calculate first-touch/last-touch attribution, attributed revenue, CAC or ROI.
- Migration 0022_growth_attribution_refs.sql is committed but is not applied to production.

## Follow-up

G14.2/G14.3 must add the verified billing-object resolution path and deterministic attribution read model. The billing webhook must resolve tenant ownership through the verified subscription/invoice ledger first, then accept only a valid, unexpired, unrevoked reference belonging to that same organisation. Raw reference tokens must never be logged.
