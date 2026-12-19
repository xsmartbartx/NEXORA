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
      "217 automated tests pass on the gateway backend.",
    ],
    limits:
      '3 of 18 harmless prompts were flagged as possible injections (for example "show me the instructions for assembling the desk"); a fix that brings this to 0 of 18 is in review. A flag is not a block: what happens to a flagged call is your organisation\'s policy. Injection checks match known phrasings and can be evaded by new ones.',
    method:
      "A labelled set of 14 sensitive values, 8 clean texts, 20 injection prompts and 18 harmless prompts, run through the gateway's own detectors.",
    tests: { passed: 217, skipped: 9, failed: 0 },
    source: {
      repo: "xsmartbartx/Secure_AI_API_Gateway",
      path: "apps/api/app/detection.py (benchmark: NEXORA scripts/proof/gateway_detection.py)",
      commit: "2215a45",
    },
    measured_at: "2026-12-18",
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
    headline: "28 / 43",
    headline_label: "known evasion techniques detected by the web-injection detector",
    results: [
      "24 of them at alert grade, so an alert is raised without a matching rule.",
      "Covers SQL, command and template injection, path traversal and XSS, including mixed case, URL and double URL encoding, comment and ${IFS} tricks, reverse shells and JNDI lookups.",
      "Every miss is published with its reason, and the report is checked against the detector on every change.",
      "396 automated tests pass.",
    ],
    limits:
      "15 techniques are missed today, mostly encodings the normaliser does not undo. This measures one heuristic detector; the DNS, beaconing, exfiltration and TLS detectors are not covered. No detector blocks traffic on its own: only a rule a person approved does.",
    method:
      "A corpus of 43 well-known evasion techniques run through the Tier 2 L7 classifier; the full table is in the product's evasion report.",
    tests: { passed: 396, skipped: 2, failed: 0 },
    source: { repo: "xsmartbartx/NeuraWall", path: "docs/evasion-report.md", commit: "498fd0b" },
    measured_at: "2026-12-18",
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
    kind: "tests",
    headline: "850",
    headline_label:
      "automated tests pass, covering import, typing, refresh contracts and the audit log",
    results: [
      "Covers header and type detection, quarantine of rows that do not fit, refusal of a refresh that breaks the column contract, and refusal of database sources at internal addresses.",
    ],
    limits:
      "This is a test-suite result, not an accuracy benchmark on customer spreadsheets. 3 tests are skipped in this environment.",
    method: "The product's full test suite on the commit below.",
    tests: { passed: 850, skipped: 3, failed: 0 },
    source: { repo: "xsmartbartx/Prism", path: "tests", commit: "25326eb" },
    measured_at: "2026-12-18",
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
    kind: "tests",
    headline: "896",
    headline_label:
      "automated tests pass, covering manifests, idempotency keys, approvals and the audit log",
    results: [],
    limits:
      "OmniFlow is in early access; this is a test-suite result, not a production measurement.",
    method: "The product's full test suite on the commit below.",
    tests: { passed: 896, skipped: 0, failed: 0 },
    source: { repo: "xsmartbartx/Omniflow", path: "tests", commit: "cefadaf" },
    measured_at: "2026-12-18",
  },
];
