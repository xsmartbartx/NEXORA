# Growth Reporting Engine (G9)

## Scope

G9 adds immutable, tenant-scoped operational report snapshots to the Growth Engine.

- Manual generation of weekly, monthly and custom-period reports.
- Aggregates for campaigns, content, approvals, leads, experiments and AI draft generation.
- Immutable JSONB snapshots with a schema version and creator metadata.
- JSON and CSV exports through an authenticated, organisation-scoped route.
- Audit events for report creation.
- No lead PII is copied into report snapshots.

## Metric semantics

The selected time window filters record creation timestamps and approval request timestamps. Campaign and content status breakdowns are the current status of records created in the selected period; they are not historical status transitions. Lead rows are aggregated by current lifecycle stage. AI draft counts come from the Growth audit action.

Revenue, CAC, conversion, activation and retention are intentionally omitted until verified billing and product-analytics mappings exist. Operational counts must not be presented as business outcomes.

## Security and integrity

- Every read and write is scoped by the active organisation.
- Export lookup requires both report ID and organisation ID.
- Snapshots are append-only from the application interface.
- CSV and JSON exports are private and non-cacheable.
- Snapshot payloads contain aggregates only, not contact details.
- Report periods are validated and capped at 366 days.

## Deferred

- Scheduled report generation.
- Delivery by email or external messaging.
- Dashboard builder and user-defined metric formulas.
- Revenue attribution and cohort analysis.
- Snapshot retention and deletion policy controls.
