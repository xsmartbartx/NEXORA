# Growth Engine G10 — Integration Hub

**Status:** provider inventory and tenant-scoped setup requests. No provider connection or external side effect is enabled.

## Delivered

- A provider catalog backed by `@nexora/integrations`, not a second hand-maintained provider list.
- Organisation-scoped integration inventory backed by `growth_integrations`.
- Setup requests create or re-open the default provider connection record in `pending` state.
- Existing `connected` and `pending` records are not downgraded by repeated requests.
- Audit event `console.growth.integration.setup_requested` records the provider and integration resource ID.
- The UI read model explicitly selects safe metadata and never selects `credential_ref`.

## Security and operational boundaries

- No browser-supplied credentials, OAuth codes, API keys, secret references or callback URLs are accepted.
- No OAuth flow, secret-manager lookup, provider HTTP client, connectivity test, webhook endpoint or workflow worker is started.
- Provider capabilities in the catalog are descriptive metadata, not proof of granted scopes or permission to execute an action.
- A `pending` record means setup has been requested; it does not mean the provider is connected.
- Tenant ownership is enforced on every database read and update through the authenticated organisation ID.

## Next implementation slices

1. Server-side secret-manager resolver with strict provider/tenant binding and no secret material in logs.
2. OAuth state/PKCE lifecycle, callback allow-list and CSRF/replay protection for OAuth providers.
3. Provider-specific credential validation and least-privilege scope verification.
4. Signed webhook ingestion with timestamp tolerance, replay protection, schema validation and idempotent event storage.
5. Worker execution with egress restrictions, approval/version re-checks, bounded retries, audit events and dead-letter handling.

Do not enable outbound email, social publishing, CRM writes or other provider side effects before those controls and the human approval boundary are independently reviewed.
