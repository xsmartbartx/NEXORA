# Growth Reporting Engine (G9)

**Status:** Implemented in `main`; follow-up hardening is under review. Production migration and deployment must be verified separately.

## Scope

- Manual weekly, monthly and custom-period report generation.
- Aggregate counts for campaigns, content, approvals, leads, experiments and recorded AI draft-generation audit events.
- Immutable organisation-scoped JSONB snapshots with schema version and creator metadata; the revised audit-backed metric uses snapshot schema v2.
- Authenticated JSON and CSV exports.
- Audit event for each snapshot, committed atomically with the snapshot.
- No lead contact details or other direct identifiers in report payloads.

## Metric semantics

The selected UTC date range filters record creation timestamps and approval-request timestamps. Status breakdowns are the current status of records created during the selected period, not historical status transitions. AI draft-generation counts represent persisted Growth audit events, not an independently reconciled count of content rows. Content and its generation event are now committed atomically; records created before that change may be undercounted.

Revenue, CAC, conversion, activation and retention are intentionally excluded until trusted billing and product-analytics mappings exist. Operational counts must not be presented as business outcomes.

## Security and integrity

- Every read and write is scoped by the active organisation.
- Export lookup requires both report ID and organisation ID.
- Database trigger prevents snapshot update, and deletion outside retention and organisation closure.
- Export responses are private and non-cacheable.
- Snapshot payloads contain aggregates only.
- Report creation and its audit event commit in one database transaction.
- AI draft content/version creation and its generation event commit in one database transaction.
- Report periods are validated and capped at 366 days.

## Scheduling, email and retention

See [automation.md](automation.md).

## Revenue

NEXORA's own revenue, retention and campaign attribution are a staff page, not part of these reports:
see [revenue.md](revenue.md).
