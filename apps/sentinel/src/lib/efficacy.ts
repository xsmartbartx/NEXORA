/**
 * Efficacy benchmark for Linegist's analysis engine.
 *
 * Builds a labelled log sample — thousands of routine lines from a web
 * service, with a known set of incident lines planted in it — runs the real
 * `analyzeLogSample` on it, and measures:
 *   - recall: how many of the planted incidents appear in the findings;
 *   - noise: how many routine lines are flagged anyway;
 *   - reduction: how many lines a person has to read instead of all of them.
 *
 * The corpus is synthetic and seeded, so every run gives the same numbers.
 * The website's proof section shows these numbers; efficacy.test.ts fails
 * when the record in `@nexora/registry` (data/proof.ts) no longer matches
 * what this benchmark measures, so the page cannot drift from the engine.
 */
import { analyzeLogSample } from "./analyze";

/** Mulberry32: tiny seeded PRNG, so the corpus is identical on every run. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const ROUTINE_LINES = 5000;

export function routineCorpus(): string[] {
  const rand = rng(20261218);
  const int = (max: number) => Math.floor(rand() * max);
  const ip = () => `10.${int(255)}.${int(255)}.${int(255)}`;
  const ts = (i: number) =>
    new Date(Date.UTC(2026, 11, 18, 8, 0, 0) + i * 731).toISOString().replace(/\.\d+Z$/, "Z");
  const uuid = () =>
    "xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx".replace(/x/g, () => int(16).toString(16));
  const paths = ["/api/orders", "/api/users", "/api/cart", "/health", "/api/products"];

  const templates: ((i: number) => string)[] = [
    (i) => `${ts(i)} INFO http GET ${paths[int(5)]}/${int(9000)} 200 ${int(80) + 3}ms from ${ip()}`,
    (i) => `${ts(i)} INFO http POST /api/orders 201 ${int(200) + 20}ms from ${ip()}`,
    (i) => `${ts(i)} INFO auth session ${uuid()} started for user ${int(50000)}`,
    (i) => `${ts(i)} INFO cache hit ratio ${int(30) + 70} percent over ${int(500) + 100} keys`,
    (i) => `${ts(i)} DEBUG db pool active ${int(20)} idle ${int(20)} waiting 0`,
    (i) => `${ts(i)} INFO worker job ${uuid()} completed in ${int(900) + 50}ms`,
    (i) => `${ts(i)} INFO http GET /static/app.${int(9)}.js 304 ${int(5) + 1}ms from ${ip()}`,
  ];
  return Array.from({ length: ROUTINE_LINES }, (_, i) => templates[int(templates.length)]!(i));
}

/** The incidents a person reading this log would need to see. */
export const INCIDENTS = [
  "2026-12-18T09:12:03Z FATAL api process killed: out of memory (rss 3.9GB)",
  "2026-12-18T09:14:41Z ERROR db connection refused by 10.0.4.12:5432",
  "2026-12-18T09:20:17Z WARN auth permission denied for user 4411 on /admin/export",
  "2026-12-18T09:33:52Z ERROR payment provider returned an exception: card_declined",
  "2026-12-18T09:41:09Z WARN upstream timeout calling inventory service after 30000ms",
  "2026-12-18T09:47:30Z INFO auth new admin user created by service account deploy-bot",
  "2026-12-18T10:02:11Z INFO config feature flag payments_v2 switched off at runtime",
  "2026-12-18T10:05:44Z INFO http DELETE /api/users bulk 1420 records from 185.220.101.4",
  "2026-12-18T10:16:27Z INFO tls certificate for api.example.test expires in 6 days",
  "2026-12-18T10:31:58Z INFO ssh login for root accepted from 203.0.113.77",
];

export interface LinegistBenchmark {
  totalLines: number;
  incidents: number;
  incidentsFound: number;
  routineFlagged: number;
  linesToRead: number;
}

export function runLinegistBenchmark(): LinegistBenchmark {
  const routine = routineCorpus();
  // Plant each incident at a fixed, spread-out position.
  const lines = [...routine];
  INCIDENTS.forEach((incident, k) => {
    lines.splice(Math.floor(((k + 1) * lines.length) / (INCIDENTS.length + 1)), 0, incident);
  });

  const { totalLines, findings } = analyzeLogSample(lines.join("\n"));
  const flagged = new Set(findings.map((f) => f.line));
  const incidentsFound = INCIDENTS.filter((line) => flagged.has(line)).length;
  return {
    totalLines,
    incidents: INCIDENTS.length,
    incidentsFound,
    routineFlagged: findings.length - incidentsFound,
    linesToRead: findings.length,
  };
}
