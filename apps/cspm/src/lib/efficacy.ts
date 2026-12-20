/**
 * Efficacy benchmark for the CSPM rule engine.
 *
 * A labelled set of cloud resources: each misconfigured one carries the rule
 * a reviewer would expect to fire, and each clean one must produce no
 * finding. `runCspmBenchmark` runs the real `scanResources` over the set and
 * counts what it caught and what it flagged by mistake. efficacy.test.ts
 * keeps the website's proof record (`@nexora/registry`, data/proof.ts) equal
 * to what this measures.
 *
 * The set covers the four resource types CSPM checks today. Resource types it
 * does not check (load balancers, KMS keys, logging) are out of scope here and
 * said so on the proof page.
 */
import { scanResources, type CloudResource } from "./scan";

export const MISCONFIGURED: { resource: CloudResource; rule: string }[] = [
  {
    rule: "s3-public-read",
    resource: { type: "s3_bucket", name: "public-read", public_read: true },
  },
  {
    rule: "s3-public-read",
    resource: { type: "s3_bucket", name: "public-access", public_access: true },
  },
  { rule: "s3-unencrypted", resource: { type: "s3_bucket", name: "plain", encrypted: false } },
  ...[22, 3389, 3306, 5432, 6379, 27017].map((port) => ({
    rule: "sg-open-sensitive-port",
    resource: {
      type: "security_group",
      name: `open-${port}`,
      ingress: [{ port, cidr: "0.0.0.0/0" }],
    },
  })),
  {
    rule: "sg-open-sensitive-port",
    resource: {
      type: "security_group",
      name: "open-22-ipv6",
      ingress: [{ port: 22, cidr: "::/0" }],
    },
  },
  {
    rule: "sg-open-ingress",
    resource: {
      type: "security_group",
      name: "open-8080",
      ingress: [{ port: 8080, cidr: "0.0.0.0/0" }],
    },
  },
  {
    rule: "iam-wildcard-admin",
    resource: { type: "iam_policy", name: "admin", actions: ["*"], resources: ["*"] },
  },
  {
    rule: "iam-wildcard-action",
    resource: {
      type: "iam_policy",
      name: "any-action",
      actions: ["*"],
      resources: ["arn:aws:s3:::logs/*"],
    },
  },
  {
    rule: "iam-wildcard-action",
    resource: { type: "iam_policy", name: "all-of-s3", actions: ["s3:*"], resources: ["*"] },
  },
  {
    rule: "db-public",
    resource: { type: "database", name: "public-db", publicly_accessible: true },
  },
  { rule: "db-unencrypted", resource: { type: "database", name: "plain-db", encrypted: false } },
];

export const CLEAN: CloudResource[] = [
  { type: "s3_bucket", name: "private", public_read: false, public_access: false, encrypted: true },
  { type: "security_group", name: "internal-db", ingress: [{ port: 5432, cidr: "10.0.0.0/16" }] },
  { type: "security_group", name: "office-ssh", ingress: [{ port: 22, cidr: "203.0.113.4/32" }] },
  {
    type: "iam_policy",
    name: "read-one-bucket",
    actions: ["s3:GetObject"],
    resources: ["arn:aws:s3:::assets/*"],
  },
  { type: "database", name: "private-db", publicly_accessible: false, encrypted: true },
];

export interface CspmBenchmark {
  misconfigurations: number;
  detected: number;
  cleanResources: number;
  falsePositives: number;
}

export function runCspmBenchmark(): CspmBenchmark {
  const detected = MISCONFIGURED.filter(({ resource, rule }) =>
    scanResources([resource]).findings.some((f) => f.rule === rule),
  ).length;
  const falsePositives = CLEAN.filter((r) => scanResources([r]).findings.length > 0).length;
  return {
    misconfigurations: MISCONFIGURED.length,
    detected,
    cleanResources: CLEAN.length,
    falsePositives,
  };
}
