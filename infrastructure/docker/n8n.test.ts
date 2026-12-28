import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { compileFunction } from "node:vm";
import { describe, expect, it } from "vitest";

// The n8n service runs only on the production host, so these tests read its configuration and
// check the parts that must agree: Compose, the workflow and the address people are told to set.
const here = path.dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(path.resolve(here, "../..", file), "utf8");

const compose = read("infrastructure/docker/docker-compose.prod.yml");
const n8n = compose.match(/^ {2}n8n:\n(?: {4}.*\n|\n)+/m)?.[0] ?? "";
const workflow = JSON.parse(read("infrastructure/n8n/growth-leads-to-hubspot.json")) as {
  nodes: {
    name: string;
    type: string;
    onError?: string;
    parameters: { path?: string; authentication?: string; jsCode?: string };
  }[];
  connections: Record<string, { main: { node: string }[][] }>;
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

describe("legal basis of a HubSpot contact", () => {
  const CONSENT = "Freely given consent from contact";
  const INTEREST = "Legitimate interest – prospect/lead";
  const CHOSEN_BY_A_PERSON = "Performance of a contract";
  const OPTIONS = [
    "Legitimate interest – existing customer",
    INTEREST,
    "Legitimate interest – other",
    CHOSEN_BY_A_PERSON,
    CONSENT,
    "Not applicable",
  ];

  interface Decision {
    action: string;
    contactId?: string;
    properties?: Record<string, string>;
    legalBasis?: string;
  }

  const code = workflow.nodes.find((node) => node.name === "Decide")?.parameters.jsCode ?? "";
  const run = compileFunction(code, ["$", "$input"]) as (
    $: (name: string) => unknown,
    $input: unknown,
  ) => { json: Decision }[];
  const first = (json: unknown) => ({ first: () => ({ json }) });

  /** Runs the workflow's own "Decide" code on what the steps before it would have answered. */
  function decide(input: {
    event?: string;
    consentStatus?: string;
    contact?: Record<string, string>;
    options?: string[];
    /** The whole answer to the question about legal bases, instead of one that lists `options`. */
    lookup?: unknown;
  }): Decision {
    const { event = "lead.updated", consentStatus = "unknown", contact } = input;
    const answers: Record<string, unknown> = {
      "Event from NEXORA": {
        body: {
          event,
          data: { id: "lead-1", email: "jane@example.com", name: "Jane Doe", consentStatus },
        },
      },
      "Find by NEXORA id": contact
        ? { statusCode: 200, body: { id: "contact-1", properties: contact } }
        : { statusCode: 404 },
    };
    const options = (input.options ?? OPTIONS).map((value) => ({ value }));
    const lookup = input.lookup ?? { statusCode: 200, body: { options } };
    const [item] = run((name) => first(answers[name]), first(lookup));
    return item!.json;
  }

  it.each([
    ["granted", CONSENT],
    ["not_required", INTEREST],
    ["denied", ""],
    ["unknown", ""],
  ])("takes a new contact's basis from the consent: %s", (consentStatus, legalBasis) => {
    expect(decide({ event: "lead.created", consentStatus })).toMatchObject({
      action: "new",
      legalBasis,
    });
  });

  it("adds a contact only when there is a basis", () => {
    const next = (name: string) =>
      workflow.connections[name]?.main.map((branch) => branch.map(({ node }) => node));
    expect(next("Is it in HubSpot?")?.[1]).toEqual(["Is there a legal basis?"]);
    expect(next("Is there a legal basis?")).toEqual([["Add the contact"], ["Nothing to do"]]);
  });

  it("follows later changes of consent on a contact it added", () => {
    const basis = (consentStatus: string, hs_legal_basis: string) =>
      decide({ consentStatus, contact: { nexora_created: "yes", hs_legal_basis } }).properties
        ?.hs_legal_basis;
    expect(basis("denied", CONSENT)).toBe("");
    expect(basis("granted", "")).toBe(CONSENT);
    expect(basis("granted", INTEREST)).toBe(CONSENT);
  });

  it("leaves a basis chosen by a person, and any contact it did not add, alone", () => {
    const contacts: Record<string, string>[] = [
      { nexora_created: "yes", hs_legal_basis: CHOSEN_BY_A_PERSON },
      { hs_legal_basis: CONSENT },
    ];
    for (const contact of contacts) {
      const { action, properties } = decide({ consentStatus: "denied", contact });
      expect(action).toBe("update");
      expect(properties?.hs_legal_basis).toBeUndefined();
    }
  });

  it("fails, to be tried again, when HubSpot lists no such basis, but still deletes", () => {
    expect(() => decide({ event: "lead.created", consentStatus: "granted", options: [] })).toThrow(
      "no legal basis",
    );
    const contact = { nexora_created: "yes" };
    expect(decide({ event: "lead.deleted", contact, options: [] })).toEqual({
      action: "delete",
      contactId: "contact-1",
    });
  });

  it("fails, but still deletes, when the question about legal bases gets no answer", () => {
    const node = workflow.nodes.find(({ name }) => name === "Read the legal bases");
    expect(node?.onError).toBe("continueRegularOutput");
    const lookup = { error: "timeout" };
    expect(() => decide({ event: "lead.created", consentStatus: "granted", lookup })).toThrow(
      "question about legal bases",
    );
    const contact = { nexora_created: "yes" };
    expect(decide({ event: "lead.deleted", contact, lookup }).action).toBe("delete");
  });
});
