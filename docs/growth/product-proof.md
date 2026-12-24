# Product proof: how the `/proof` numbers are measured

The website's "Proven, not promised" band (home page) and `/proof` page render
`packages/registry/src/data/proof.ts`. Every number there comes from a
benchmark or a test suite below. When a product changes, re-run its row and
update the record, including `measured_at` and `source.commit`.

## Benchmarks in this repository (enforced)

| Product  | Benchmark                                                                                     | Test that keeps the record honest        |
| -------- | --------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Linegist | `apps/sentinel/src/lib/efficacy.ts`: 5,000 seeded routine log lines with 10 planted incidents | `apps/sentinel/src/lib/efficacy.test.ts` |
| CSPM     | `apps/cspm/src/lib/efficacy.ts`: 16 labelled misconfigurations, 5 clean resources             | `apps/cspm/src/lib/efficacy.test.ts`     |

`npx vitest run apps/sentinel apps/cspm packages/registry` fails if the engine
and the published record disagree.

Writing these benchmarks found three real gaps, all fixed in the same change:

- Linegist: numbers glued to a unit (`92ms`, `3.9GB`) were not normalised, so
  every timed request line looked unique and the 100-finding cap filled with
  noise before any real incident (0 of 10 found before the fix, 10 of 10 after).
- CSPM: ports open to IPv6 `::/0` were not flagged.
- CSPM: service-wide IAM wildcards such as `s3:*` were not flagged.

## Products in their own repositories (re-run after a release)

Gateway and NeuraWall were measured on 20 December 2026 against a fresh clone, as each
repository's CI does. The others were re-measured on 23 December 2026, after billing moved to
Core (which removed Vigilo's and CodeReviewer's own Stripe tests). For AUREX, Prism and OmniFlow
the suite result is the green CI run on the commit; Vigilo, CodeReviewer and the Vigilo, Prism
and OmniFlow benchmarks were run locally on it.

| Product                | Repository @ commit             | Command                                                                                                                      | Result                                                                                                     |
| ---------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Secure AI Gateway      | Secure_AI_API_Gateway @ 058d7f9 | `cd apps/api && pytest -q`                                                                                                   | 228 passed, 9 skipped                                                                                      |
| Gateway detectors      | same                            | `python3 -I scripts/proof/gateway_detection.py <checkout>` (from this repo)                                                  | 14/14 sensitive, 0/8 clean flagged, 20/20 injections, 0/18 benign flagged                                  |
| Vigilo                 | Vigilo @ 10c6a05                | CI env (`DATABASE_URL`, `REDIS_URL`, moto S3 on :9000, bucket `vigilo-evidence`), `alembic upgrade head`, `uv run pytest -q` | 827 passed                                                                                                 |
| Vigilo golden fixtures | same                            | `vigilo_cli.pipeline.evaluate` on `fixtures/golden-targets/*.json`                                                           | good: 55 pass, 2 n/a, 100 A; bad: 49 of 57 fail, 8 critical, 0 F                                           |
| NeuraWall              | NeuraWall @ f831131             | `uv run pytest -q`; `uv run python scripts/evasion_report.py --check`                                                        | 489 passed, 2 skipped; report current (42 of 43, 0 findings on 58 legitimate paths)                        |
| AUREX                  | Aurex @ 01e3465                 | `AUREX_TEST_DATABASE_URL=… uv run pytest` (includes `-m eval`)                                                               | 218 passed; eval: 7/7 questions with 100% reference resolution and numeric fidelity, 0/5 injections leaked |
| Prism                  | Prism @ 8f17df5                 | `pip install -r requirements/ci.txt && pytest`; `python -m tools.import_benchmark --check`                                   | 904 passed; 61 columns: 55 correct, 6 flagged, 0 silent errors                                             |
| CodeReviewer           | CodeReviewer @ a9dfd8f          | `npm ci && npx vitest run`                                                                                                   | 132 passed                                                                                                 |
| OmniFlow               | Omniflow @ 4e6d1f2              | `npm ci && npx vitest run` (includes `tests/orchestration/saga-chaos.test.ts`)                                               | 909 passed; 60/60 seeded workflows as promised, 33/33 hard kills recovered                                 |

## Rules

- No estimates, customer quotes or projections on the proof page.
- Every record states its limits. A benchmark that only shows wins is not proof.
- Publish only a passing suite (`tests.failed` must be 0; a registry test checks it).
- Next benchmark to add: CodeReviewer review quality (real bugs caught on a
  labelled set of pull requests). Until then its proof is the test suite only.
