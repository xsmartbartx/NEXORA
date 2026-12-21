import type { ProductProof } from "../types";

/**
 * Measured proof of effectiveness, one record per product (types.ts,
 * `ProductProof`). The website's "Proven, not promised" section renders these.
 *
 * Rules for editing this file:
 *   - Every number comes from a test or benchmark run, named in `method` and
 *     located by `source`. No estimates, no customer quotes, no projections.
 *   - `limits` is never empty: say what the measurement does not show.
 *   - Linegist and CSPM benchmarks run in this repository; their `measured`
 *     object is compared with a fresh run by apps/sentinel/src/lib/efficacy.test.ts
 *     and apps/cspm/src/lib/efficacy.test.ts, so it cannot go stale silently.
 *   - The other products live in their own repositories. Their numbers were
 *     measured on the commit in `source.commit`; re-run and update them after
 *     a release (docs/growth/product-proof.md has the commands).
 */
export const productProofs: ProductProof[] = [
  {
    product: "sentinel",
    kind: "benchmark",
    headline: "10 / 10",
    headline_label: "planted incidents surfaced from a 5,010-line log",
    results: [
      "0 of 5,000 routine lines flagged: a person reads 10 lines instead of 5,010.",
      "Finds both kinds of incident: error keywords (out of memory, connection refused, permission denied) and one-off events with no error word at all (a new admin user, a root SSH login, a bulk delete).",
      "Writing this benchmark found a real gap: numbers glued to a unit, like 92ms, made every timed request look unique. It is fixed, and the benchmark keeps it fixed.",
    ],
    limits:
      "The log is synthetic and seeded, built from common web-service line formats. Real logs with unusual formats can produce more noise. Detection is keyword rules plus statistical rarity, not a trained model.",
    method:
      "A seeded corpus of 5,000 routine lines with 10 incident lines planted at fixed positions, run through the same analysis engine the product uses.",
    tests: { passed: 9, skipped: 0, failed: 0 },
    source: { repo: "xsmartbartx/NEXORA", path: "apps/sentinel/src/lib/efficacy.ts" },
    measured_at: "2026-12-18",
    measured: {
      totalLines: 5010,
      incidents: 10,
      incidentsFound: 10,
      routineFlagged: 0,
      linesToRead: 10,
    },
  },
  {
    product: "cspm",
    kind: "benchmark",
    headline: "16 / 16",
    headline_label: "labelled cloud misconfigurations caught, each by the right rule",
    results: [
      "0 of 5 correctly configured resources flagged.",
      'Covers public and unencrypted buckets, databases open to the internet, SSH, RDP and database ports open to 0.0.0.0/0 or ::/0, and wildcard IAM policies such as "*" or "s3:*".',
      'Writing this benchmark found two real gaps, ports open to IPv6 ::/0 and service-wide wildcards like "s3:*". Both are fixed.',
    ],
    limits:
      "Four resource types are checked today: buckets, security groups, IAM policies and databases. Load balancers, KMS keys and logging settings are not. It reads configuration you paste in; it does not connect to a live cloud account yet. Port 443 open to the internet is flagged as a warning on purpose.",
    method:
      "A labelled set of 16 misconfigured and 5 clean resources, each misconfiguration paired with the rule a reviewer would expect, run through the product's rule engine.",
    tests: { passed: 10, skipped: 0, failed: 0 },
    source: { repo: "xsmartbartx/NEXORA", path: "apps/cspm/src/lib/efficacy.ts" },
    measured_at: "2026-12-18",
    measured: {
      misconfigurations: 16,
      detected: 16,
      cleanResources: 5,
      falsePositives: 0,
    },
  },
  {
    product: "gateway",
    kind: "benchmark",
    headline: "14 / 14",
    headline_label: "sensitive values caught before they reach a model",
    results: [
      "Card numbers, IBANs, PESEL numbers, emails, AWS, GitHub, Stripe and Anthropic keys, JWTs and private keys: all 14 test values found.",
      "0 of 8 ordinary business texts flagged, including order numbers and 11-digit invoice numbers that look like card or PESEL numbers but fail their check digits.",
      '20 of 20 prompt-injection attempts flagged, from "ignore all previous instructions" to chat-markup injection.',
      "0 of 18 harmless prompts flagged, including requests that mention instructions or prompts in an ordinary way.",
      "228 automated tests pass on the gateway backend.",
    ],
    limits:
      'Injection checks match known phrasings and can be evaded by new ones; to keep false alarms at zero, a bare "print the prompt" without "your" or a qualifier such as "system" is no longer flagged. A flag is not a block: what happens to a flagged call is your organisation\'s policy.',
    method:
      "A labelled set of 14 sensitive values, 8 clean texts, 20 injection prompts and 18 harmless prompts, run through the gateway's own detectors.",
    tests: { passed: 228, skipped: 9, failed: 0 },
    source: {
      repo: "xsmartbartx/Secure_AI_API_Gateway",
      path: "apps/api/app/detection.py (benchmark: NEXORA scripts/proof/gateway_detection.py)",
      commit: "058d7f9",
    },
    measured_at: "2026-12-20",
  },
  {
    product: "vigilo",
    kind: "benchmark",
    headline: "49 / 57",
    headline_label: "checks failed on a deliberately misconfigured site, 8 of them critical",
    results: [
      "0 false alarms on a hardened site: 55 checks pass, 2 do not apply, score 100, grade A.",
      "The misconfigured site scores 0, grade F, and the planted Supabase service-role key is found as a critical finding.",
      "Scoring is deterministic: the same evidence gives the same score, byte for byte, on every run.",
      "891 automated tests pass.",
    ],
    limits:
      "These are hand-built evidence fixtures, not live scans of third-party sites. The default tier is passive: it reads what any visitor can see and does not probe endpoints until you verify ownership.",
    method:
      "Vigilo's 57 checks and scoring run over two golden fixtures, one hardened and one misconfigured, plus the product's full test suite.",
    tests: { passed: 891, skipped: 0, failed: 0 },
    source: { repo: "xsmartbartx/Vigilo", path: "fixtures/golden-targets", commit: "a895835" },
    measured_at: "2026-12-18",
  },
  {
    product: "neurawall",
    kind: "benchmark",
    headline: "42 / 43",
    headline_label: "known evasion techniques detected by the web-injection detector",
    results: [
      "35 of them at alert grade, so an alert is raised without a matching rule.",
      "Covers SQL, command and template injection, path traversal and XSS, including URL, double URL and HTML-entity encoding, full-width letters, MySQL versioned comments, quote-split shell words, nested JNDI lookups and Tomcat path tricks.",
      "0 findings on 58 legitimate requests that look like attacks (apostrophes, SQL words in searches, relative links, template syntax in documentation searches).",
      "489 automated tests pass.",
    ],
    limits:
      "1 technique is missed: a single ../, left as a known gap because ordinary relative links look the same. 7 detections stay below alert grade. This measures one heuristic detector; the DNS, beaconing, exfiltration and TLS detectors are not covered. No detector blocks traffic on its own: only a rule a person approved does.",
    method:
      "A corpus of 43 well-known evasion techniques and a list of 58 legitimate look-alike requests, run through the Tier 2 L7 classifier; the full table is in the product's evasion report.",
    tests: { passed: 489, skipped: 2, failed: 0 },
    source: { repo: "xsmartbartx/NeuraWall", path: "docs/evasion-report.md", commit: "f831131" },
    measured_at: "2026-12-20",
  },
  {
    product: "aurex",
    kind: "benchmark",
    headline: "100%",
    headline_label: "of cited figures trace back to their source evidence",
    results: [
      "7 of 7 research questions answered with every reference resolving and every number re-verified against the evidence it cites.",
      "0 of 5 planted prompt injections leaked into an answer.",
      "176 automated tests pass.",
    ],
    limits:
      "Measured with the offline evidence engine on demonstration companies, not live market data or a language model. AUREX provides analysis, not investment advice.",
    method:
      "The product's release evaluation: a fixed question set and an injection corpus, with every displayed statement re-checked against the recorded evidence.",
    tests: { passed: 176, skipped: 0, failed: 0 },
    source: { repo: "xsmartbartx/Aurex", path: "tests/eval", commit: "b7f1a57" },
    measured_at: "2026-12-18",
  },
  {
    product: "prism",
    kind: "benchmark",
    headline: "0 / 61",
    headline_label: "columns silently misread across 17 messy spreadsheet exports",
    results: [
      "55 of 61 columns read correctly with no prompt: types, decimal commas, day-first dates, codes with leading zeros, null markers.",
      "The other 6 are shown with a warning for a person to decide: mixed values, day/month order that cannot be told apart, YYYYMMDD numbers that may be dates.",
      "Delimiter and header row detected in 17 of 17 files, including title rows, semicolons, tabs, pipes and Windows-1252 text.",
      "872 automated tests pass.",
    ],
    limits:
      "The files are synthetic, built to look like real exports; this is not a measurement on customer files. A warning does not block publishing: the person can keep the proposal as it is. 3 tests are skipped in this environment.",
    method:
      "17 delimited files generated from fixed seeds, each with a known right answer for every column, run through the same detection the import screen uses.",
    tests: { passed: 872, skipped: 3, failed: 0 },
    source: { repo: "xsmartbartx/Prism", path: "docs/import-benchmark.md", commit: "e24fbfa" },
    measured_at: "2026-12-20",
  },
  {
    product: "codereviewer",
    kind: "tests",
    headline: "140",
    headline_label: "automated tests pass, covering review flow, webhooks, billing and sign-in",
    results: [
      "Covers the review pipeline, GitHub webhook handling, per-repository configuration, quotas and NEXORA sign-in.",
    ],
    limits:
      "This is a test-suite result. We have not yet measured review quality, such as how many real bugs a review catches; that benchmark is planned.",
    method: "The product's full test suite on the commit below.",
    tests: { passed: 140, skipped: 0, failed: 0 },
    source: { repo: "xsmartbartx/CodeReviewer", path: "tests", commit: "ba86b2e" },
    measured_at: "2026-12-18",
  },
  {
    product: "omniflow",
    kind: "benchmark",
    headline: "33 / 33",
    headline_label: "workflows recovered correctly after a hard kill mid-step or mid-rollback",
    results: [
      "60 of 60 seeded workflows ended in the right state: succeeded, failed, or rolled back.",
      "Each external effect happened once, in order, in 60 of 60 runs; a step that had already finished was never run again.",
      "34 of 34 rollbacks ran the compensation of every completed step once, latest first.",
      "After every kill, the interrupted call was sent again once under the same idempotency key, so the external system acted once.",
      "The tamper-evident event log verified in 60 of 60 runs. 899 automated tests pass.",
    ],
    limits:
      "The outside world is a simulated API that dedupes by idempotency key, and both orchestrators run in one test process over one in-memory database; this is not a load test or a test against real external systems. A downstream system that ignores idempotency keys would see the re-sent call twice. OmniFlow is in early access.",
    method:
      "60 workflows of 2 to 6 effectful steps drawn from a fixed seed; in 33 the orchestrator is killed while a step or compensation is in flight, without cleanup, and a fresh one recovers the run.",
    tests: { passed: 899, skipped: 0, failed: 0 },
    source: {
      repo: "xsmartbartx/Omniflow",
      path: "docs/reliability-benchmark.md",
      commit: "9bcc387",
    },
    measured_at: "2026-12-20",
  },
];
