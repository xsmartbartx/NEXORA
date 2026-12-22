import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// The n8n service runs only on the production host, so these tests read its configuration and
// check the parts that must agree: Compose, the workflow and the address people are told to set.
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(path.resolve(here, "../..", file), "utf8");

const compose = read("infrastructure/docker/docker-compose.prod.yml");
const n8n = compose.match(/^ {2}n8n:\n(?: {4}.*\n|\n)+/m)?.[0] ?? "";
const workflow = JSON.parse(read("infrastructure/n8n/growth-leads-to-hubspot.json")) as {
  nodes: { type: string; parameters: { path?: string; authentication?: string } }[];
};

describe("n8n in production", () => {
  it("has no public port: anything Compose publishes is on the host's loopback", () => {
    const ports = [...compose.matchAll(/^ {4}ports:\n((?: {6}- .*\n)+)/gm)].flatMap((match) =>
      match[1]!.trim().split("\n"),
    );
    expect(ports.length).toBeGreaterThan(0);
    for (const port of ports) expect(port).toMatch(/"127\.0\.0\.1:/);
  });

  it("starts only when asked for, on a fixed version", () => {
    expect(n8n).toContain('profiles: ["automation"]');
    expect(n8n).toMatch(/image: n8nio\/n8n:\d+\.\d+\.\d+$/m);
  });

  it("answers at the address the setup guide and .env.prod.example give", () => {
    const hook = workflow.nodes.find((node) => node.type === "n8n-nodes-base.webhook");
    expect(hook?.parameters.authentication).toBe("headerAuth");
    const base = n8n.match(/WEBHOOK_URL: (\S+)/)?.[1];
    const url = `${base}webhook/${hook?.parameters.path}`;
    expect(url).toBe("http://n8n:5678/webhook/nexora-growth");
    expect(read("docs/growth/automation.md")).toContain(url);
    expect(read("infrastructure/docker/.env.prod.example")).toContain(url);
  });
});
