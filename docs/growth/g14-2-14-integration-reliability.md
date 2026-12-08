# G14.2.14 — Integration reliability gate

## Scope

This stage adds an isolated PostgreSQL validation path for the Stripe revenue reconciliation migration chain and its database invariants. It does not call Stripe, mutate production data, deploy services, or advance revenue coverage.

## Automated checks

The GitHub Actions workflow starts a disposable PostgreSQL 16 service and:

1. installs the lockfile-pinned workspace dependencies;
2. applies the complete Drizzle migration chain, including migrations 0022–0030;
3. verifies the tenant-scoped recovery foreign key and uniqueness of monthly/recovery schedule keys;
4. verifies that recovery lineage and schedule identity cannot be rebound;
5. verifies append-only source invoice and adjustment staging;
6. verifies checkpoint progress cannot move backwards;
7. runs the repository Vitest suite and workspace typechecks.

The database invariant script creates uniquely named test tenants and records. The workflow database is ephemeral; it is not connected to any production or customer environment.

## Trigger behavior

The workflow listens to pull requests that touch reconciliation code, database migrations/schema, the invariant script, or the workflow itself. It intentionally has no branch filter, so it can validate stacked feature PRs regardless of their target branch. It also supports manual dispatch after the workflow is available on the repository default branch.

GitHub only runs a pull-request workflow when the workflow definition exists on the PR base branch. Therefore this workflow file, added in this stacked PR, will become an automatic gate for later PRs once its containing change is present in their base branch. It does not retroactively activate CI for the current PR.

## Validation boundary

A green run validates migrations, selected database invariants, unit tests and TypeScript. It does not prove Stripe API behavior, worker concurrency under load, external webhook delivery, financial correctness against a live Stripe account, or production readiness. Those require separate test-mode and operational validation.
