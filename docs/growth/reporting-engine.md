# Growth Reporting Engine (G9)

**Status:** Implemented on `feat/growth-reports-p0`; migration and CI validation pending.

## Scope

- Manual weekly, monthly and custom-period report generation.
- Aggregate counts for campaigns, content, approvals, leads, experiments and AI draft generation.
- Immutable organisation-scoped JSONB snapshots with schema version and creator metadata.
- Authenticated JSON and CSV exports.
- Audit event for each snapshot.
- No lead contact details or other direct identifiers in report payloads.

## Metric semantics

The selected UTC date range filters record creation timestamps and approval-request timestamps. Status breakdowns are the current status of records created during the selected period, not historical status transitions. AI draft counts come from the Growth audit action.

Revenue, CAC, conversion, activation and retention are intentionally excluded until trusted billing and product-analytics mappings exist. Operational counts must not be presented as business outcomes.

## Security and integrity

- Every read and write is scoped by the active organisation.
- Export lookup requires both report ID and organisation ID.
- Database trigger prevents snapshot update and deletion.
- Export responses are private and non-cacheable.
- Snapshot payloads contain aggregates only.
- Report periods are validated and capped at 366 days.

## Deferred

- Scheduled report generation.
- Email or external messaging delivery.
- Revenue attribution and cohort analysis.
- Snapshot retention controls.
