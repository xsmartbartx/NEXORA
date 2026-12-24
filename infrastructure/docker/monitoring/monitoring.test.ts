import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The monitoring config is only loaded on the production host (postgres-exporter, Grafana
// provisioning), so these tests read it and check that its parts agree with each other and with
// the Console code that writes the audit events it counts.
const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../../..");
const read = (file: string) => readFileSync(path.join(repo, file), "utf8");

const queries = read("infrastructure/docker/monitoring/postgres-exporter-queries.yaml");
const rules = read("infrastructure/docker/monitoring/grafana-provisioning/alerting/rules.yaml");
const compose = read("infrastructure/docker/docker-compose.prod.yml");

/** postgres-exporter names each column `<top-level key>_<column>`. */
function exportedMetrics(): string[] {
  const metrics: string[] = [];
  let prefix = "";
  for (const line of queries.split("\n")) {
    const top = line.match(/^([a-z][a-z0-9_]*):\s*$/);
    if (top) prefix = top[1]!;
    const column = line.match(/^ {4}- ([a-z][a-z0-9_]*):\s*$/);
    if (column && prefix) metrics.push(`${prefix}_${column[1]}`);
  }
  return metrics;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

const ruleCount = (rules.match(/^ {6}- uid: /gm) ?? []).length;

describe("growth report monitoring", () => {
  it("exports the report and automation metrics the alerts and docs describe", () => {
    expect(exportedMetrics()).toEqual([
      "nexora_growth_reports_created_1h",
      "nexora_growth_reports_failed_1h",
      "nexora_growth_reports_exported_1h",
      "nexora_growth_reports_export_failed_1h",
      "nexora_growth_reports_generation_max_ms_1h",
      "nexora_growth_reports_export_max_ms_1h",
      "nexora_growth_automation_dead_letters",
      "nexora_growth_automation_oldest_due_age_seconds",
    ]);
  });

  it("alerts only on metrics that the exporter query defines", () => {
    const used = new Set(rules.match(/\bnexora_[a-z0-9_]+/g) ?? []);
    expect(used.size).toBeGreaterThan(0);
    for (const metric of used) expect(exportedMetrics()).toContain(metric);
  });

  it("counts audit actions that Console actually writes", () => {
    const actions = [...new Set(queries.match(/'console\.growth\.report\.[a-z_]+'/g) ?? [])].map(
      (quoted) => quoted.slice(1, -1),
    );
    expect(actions).toEqual(
      expect.arrayContaining([
        "console.growth.report.snapshot_created",
        "console.growth.report.snapshot_failed",
        "console.growth.report.exported",
        "console.growth.report.export_failed",
      ]),
    );
    const consoleCode = sourceFiles(path.join(repo, "apps/console/src"))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    for (const action of actions) expect(consoleCode, action).toContain(`"${action}"`);
  });

  it("gives every column a value, so a quiet hour is 0 and not missing data", () => {
    const selects = [...queries.matchAll(/^ {4}SELECT\n([\s\S]*?)^ {4}FROM /gm)];
    const columns = selects.flatMap(([, select]) =>
      select!.split(/,\n/).map((column) => column.trim()),
    );
    expect(columns).toHaveLength(exportedMetrics().length);
    for (const column of columns) expect(column).toMatch(/^(count\(\*\)|coalesce\()/);
  });

  it("alerts on automation events given up on, or due for over 30 minutes, in either table", () => {
    const query = queries.slice(queries.indexOf("\nnexora_growth_automation:"));
    expect(query).toContain("FROM growth_workflow_runs");
    expect(query).toContain("FROM growth_automation_outbox");
    const rule = rules.slice(rules.indexOf("- uid: growth-automation-undelivered"));
    expect(rule).toContain(
      "expr: sum(nexora_growth_automation_dead_letters) + clamp_min(max(nexora_growth_automation_oldest_due_age_seconds) - 1800, 0)",
    );
  });

  it("is mounted into postgres-exporter with the query-path flag", () => {
    const exporter = compose.slice(
      compose.indexOf("\n  postgres-exporter:\n"),
      compose.indexOf("\n  redis-exporter:\n"),
    );
    expect(exporter).toContain('"--extend.query-path=/etc/postgres-exporter/queries.yaml"');
    expect(exporter).toContain(
      "./monitoring/postgres-exporter-queries.yaml:/etc/postgres-exporter/queries.yaml:ro",
    );
  });

  it("keeps the documented alert rule counts in step with rules.yaml", () => {
    const words = [
      "zero",
      "one",
      "two",
      "three",
      "four",
      "five",
      "six",
      "seven",
      "eight",
      "nine",
      "ten",
    ];
    const word = words[ruleCount] ?? String(ruleCount);
    const readme = read("infrastructure/docker/README.md");
    expect(readme).toContain(`${word[0]!.toUpperCase()}${word.slice(1)} rules (\``);
    // Whitespace-insensitive: Prettier re-wraps the Markdown.
    expect(read("docs/ops/notification-hub.md").replace(/\s+/g, " ")).toContain(
      `\`grafana_alerting_schedule_alert_rules\` is ${ruleCount} in Grafana's`,
    );
  });

  it("treats missing data as an alert in every rule", () => {
    expect(rules.match(/^ {8}noDataState: Alerting$/gm) ?? []).toHaveLength(ruleCount);
    expect(rules.match(/^ {8}execErrState: Alerting$/gm) ?? []).toHaveLength(ruleCount);
  });
});
