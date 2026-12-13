# Growth Engine G8.1 — content revisions

**Status:** Implemented on `feat/growth-content-revisions`; validation pending.

## Scope

G8.1 adds a controlled revision workflow to the existing Content Studio. It reuses
`growth_content_items`, `growth_content_versions` and `growth_approvals`; no
parallel content store or migration is introduced.

## Behaviour

- Content Studio lists each content item once and shows its latest version.
- The version history lists immutable version identifiers and creation timestamps.
- Content Studio provides a bounded line-by-line comparison between the latest and immediately previous versions (up to 400 lines per version).
- Editing starts from the latest body and saves a new version; an existing version is
  never overwritten.
- Version allocation is serialised per organisation/content item with a PostgreSQL
  transaction-scoped advisory lock. The existing unique item/version index remains a
  final integrity guard.
- Creating a new version returns the item to `draft`.
- Pending approvals for older versions are withdrawn. Previously completed approval
  decisions remain historical records and do not transfer to the new version.
- Approval requests and review decisions are accepted only for the latest version; request, review and revision operations use the same transaction-scoped lock to prevent stale-version races.
- The new version must be submitted for approval independently.
- All reads and writes are scoped to the active organisation and audited.

## Security and operational boundaries

- The server resolves organisation and actor identity; browser-supplied `org_id` is
  never trusted.
- Archived content cannot be revised.
- Revision body is validated and capped at 50,000 characters.
- No publishing, scheduling, email delivery, CRM sync or n8n execution is triggered.
- This slice does not yet include a side-by-side historical version selector or structured source-evidence
  editor; those remain subsequent G8 work.

## Acceptance checks

- [x] A revision creates a new immutable version.
- [x] Version history is visible in Content Studio.
- [x] Pending approvals for superseded versions are withdrawn.
- [x] New versions return to draft and require a new approval.
- [x] No external side effect is enabled.
- [ ] Run repository formatting, typecheck, lint, relevant tests and Console build in CI.
- [ ] Verify tenant isolation and approval invalidation against a test database.
