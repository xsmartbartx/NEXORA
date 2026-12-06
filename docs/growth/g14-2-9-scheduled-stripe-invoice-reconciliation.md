# G14.2.9 — Scheduled Stripe Invoice Reconciliation

## Delivered

- Fixed the recursive worker-runtime input validator introduced in G14.2.8.
- Added bounded eligible-tenant discovery in the billing package. The caller cannot supply an organisation list.
- Added an internal API endpoint:
  `POST /internal/cron/growth-revenue-reconciliation`
- The endpoint uses POST because it claims worker leases and advances reconciliation state.
- The endpoint requires an exact Bearer token and uses constant-time comparison.
- It processes at most 5 organisations per invocation, sequentially.
- Each organisation gets at most one leased worker claim and one Stripe invoice page per invocation.
- Added a GitHub Actions schedule every five minutes and a manual `workflow_dispatch` trigger.
- Added authentication tests for missing, malformed, short and incorrect cron tokens.

## Required deployment configuration

Configure these GitHub Actions repository secrets:

- `NEXORA_API_URL`: HTTPS base URL of the deployed NEXORA API application, without a required trailing slash.
- `CRON_SECRET`: a random secret with at least 32 characters. Configure the identical value as an environment variable on the API deployment.

The workflow calls the API route using `POST` and `Authorization: Bearer <CRON_SECRET>`. The API returns only aggregate job counts; it does not expose organisation identifiers or Stripe data.

GitHub scheduled workflows execute from the repository's default branch. The five-minute schedule becomes active only after this workflow is merged into that branch and the deployment secrets are configured. Neither action has been performed by this PR.

## Bounded execution and fairness

- At most 5 eligible organisations are selected per scheduler tick.
- Candidate ordering uses the oldest run `updated_at` per organisation.
- The worker processes one page per organisation; later pages are picked up by subsequent ticks.
- GitHub Actions concurrency prevents overlapping scheduled invocations of this workflow.
- Per-run database leases still provide the final concurrency guard across independent schedulers.

## Security and operational boundaries

- No public browser endpoint or caller-supplied tenant ID.
- Cron authentication fails closed if `CRON_SECRET` is missing or shorter than 32 characters.
- Stripe operations remain read-only.
- No payment, refund, credit-note or revenue-ledger mutation.
- No watermark advancement and no coverage certification.
- No production secrets were created or changed.
- No production database migration was executed.
- The route requires the API deployment to have `DATABASE_URL`, `STRIPE_SECRET_KEY` and `CRON_SECRET`.

## Validation status

- Static source review completed for route, runtime and workflow wiring.
- Unit tests are present for cron authentication and worker input validation.
- Tests, typecheck, build, GitHub Actions execution, deployment, scheduler invocation and database concurrency tests have not been run in this environment.
