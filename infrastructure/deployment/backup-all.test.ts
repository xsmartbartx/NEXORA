import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "backup-all.sh");
const text = readFileSync(script, "utf8");

function backUpOmniflow(parts: string[], failingCopy = "none") {
  const root = mkdtempSync(path.join(os.tmpdir(), "backup-all-"));
  const [bin, box, work] = ["bin", "box", "work"].map((d) => path.join(root, d)) as [
    string,
    string,
    string,
  ];
  for (const d of [bin, box, work]) mkdirSync(d);
  writeFileSync(
    path.join(bin, "docker"),
    `#!/usr/bin/env bash
set -e
case "$1" in
  inspect) echo true ;;
  cp) [[ "$2" != *"$FAIL" ]] || exit 1; cp -R "$BOX/$(basename "\${2#*:}")" "$3" ;;
  exec)
    shift 2
    case "$1" in
      omniflow) f="$BOX/$(basename "$4")"; echo db > "$f"; for p in $PARTS; do mkdir "$f.$p"; echo x > "$f.$p/x.txt"; done ;;
      test) test -d "$BOX/$(basename "$3")" ;;
      rm) shift 2; for f in "$@"; do rm -rf "$BOX/$(basename "$f")"; done ;;
    esac ;;
esac
`,
  );
  chmodSync(path.join(bin, "docker"), 0o755);
  const block = text.slice(text.indexOf('omniflow_failed=""'), text.indexOf('tar czf "$archive"'));
  const run = spawnSync("bash", ["-c", `set -euo pipefail; stamp=s; ${block}`], {
    encoding: "utf8",
    env: {
      PATH: `${bin}:${process.env.PATH ?? ""}`,
      BOX: box,
      PARTS: parts.join(" "),
      FAIL: failingCopy,
      work,
    },
  });
  expect(run.status, run.stderr).toBe(0);
  const archive = path.join(work, "omniflow-data.tar.gz");
  const list = (command: string, args: string[]) =>
    spawnSync(command, args, { encoding: "utf8" })
      .stdout.split("\n")
      .map((f) => f.replace(/^\.\//, ""))
      .filter((f) => f !== "" && !f.endsWith("/"))
      .sort();
  return {
    failed: run.stdout,
    archived: existsSync(archive) ? list("tar", ["tzf", archive]) : [],
    left: list("ls", ["-A", box]),
  };
}

describe("backup-all.sh", () => {
  it("is valid bash and fails on any error", () => {
    expect(spawnSync("bash", ["-n", script]).status).toBe(0);
    expect(text).toContain("set -euo pipefail");
  });

  it("uploads in one part: multipart needs permissions the instance policy does not grant", () => {
    const upload = text.slice(text.indexOf("oci os object put"));
    expect(upload.split("\n").slice(0, 3).join(" ")).toContain("--no-multipart");
  });

  it("expires old archives before it writes the new one", () => {
    expect(text.indexOf("-mtime +14 -delete")).toBeGreaterThan(-1);
    expect(text.indexOf("-mtime +14 -delete")).toBeLessThan(text.indexOf('tar czf "$archive"'));
  });

  it("refuses to archive a volume that does not exist instead of backing up an empty one", () => {
    const check = text.indexOf("docker volume inspect");
    expect(check).toBeGreaterThan(-1);
    expect(check).toBeLessThan(text.indexOf("docker run --rm"));
    for (const volume of ["neurawall_cpdata", "vigilo-self-host_vigilo_self_host_minio_data"]) {
      expect(text.slice(0, text.indexOf("docker volume inspect") + 200)).toContain(volume);
    }
  });

  it("dumps every product database, CodeReviewer's included", () => {
    for (const [container, db] of [
      ["vigilo-self-host-postgres-1", "vigilo"],
      ["nexora-postgres-1", "nexora"],
      ["neurawall-postgres-1", "neurawall"],
      ["codereviewer-postgres-1", "codereviewer"],
      ["prism-postgres-1", "prism"],
      ["aurex-db-1", "aurex"],
      ["gateway-postgres-1", "gateway"],
    ]) {
      expect(text).toMatch(
        new RegExp(`docker exec ${container} pg_dump .* > "\\$work/${db}-postgres.dump"`),
      );
    }
  });

  it("still archives every other product when Prism is stopped, then fails without a heartbeat", () => {
    const prism = text.indexOf('prism_failed=""');
    expect(prism).toBeGreaterThan(-1);
    expect(prism).toBeLessThan(text.indexOf('tar czf "$archive"'));
    expect(text).toContain("docker inspect -f '{{.State.Running}}' prism-postgres-1");
    expect(text).toMatch(/\|\| prism_failed="pg_dump of prism-postgres-1 failed"/);
    const tail = text.slice(text.indexOf("OK off-site"));
    expect(tail.indexOf('if [[ -n "$prism_failed" ]]')).toBeLessThan(
      tail.indexOf("$HEARTBEAT.tmp"),
    );
    expect(tail).toContain("heartbeat not advanced");
  });

  it("still archives every other product when AUREX is stopped, then fails without a heartbeat", () => {
    const aurex = text.indexOf('aurex_failed=""');
    expect(aurex).toBeGreaterThan(-1);
    expect(aurex).toBeLessThan(text.indexOf('tar czf "$archive"'));
    expect(text).toContain("docker inspect -f '{{.State.Running}}' aurex-db-1");
    expect(text).toMatch(/\|\| aurex_failed="pg_dump of aurex-db-1 failed"/);
    const tail = text.slice(text.indexOf("OK off-site"));
    expect(tail.indexOf('if [[ -n "$aurex_failed" ]]')).toBeGreaterThan(-1);
    expect(tail.indexOf('if [[ -n "$aurex_failed" ]]')).toBeLessThan(
      tail.indexOf("$HEARTBEAT.tmp"),
    );
  });

  it("still archives every other product when Gateway is stopped, then fails without a heartbeat", () => {
    const gateway = text.indexOf('gateway_failed=""');
    expect(gateway).toBeGreaterThan(-1);
    expect(gateway).toBeLessThan(text.indexOf('tar czf "$archive"'));
    expect(text).toContain("docker inspect -f '{{.State.Running}}' gateway-postgres-1");
    expect(text).toMatch(/\|\| gateway_failed="pg_dump of gateway-postgres-1 failed"/);
    const tail = text.slice(text.indexOf("OK off-site"));
    expect(tail.indexOf('if [[ -n "$gateway_failed" ]]')).toBeGreaterThan(-1);
    expect(tail.indexOf('if [[ -n "$gateway_failed" ]]')).toBeLessThan(
      tail.indexOf("$HEARTBEAT.tmp"),
    );
  });

  it("snapshots OmniFlow with its own command, cleans up, and fails without a heartbeat on trouble", () => {
    const block = text.slice(
      text.indexOf('omniflow_failed=""'),
      text.indexOf('tar czf "$archive"'),
    );
    expect(block).toContain("docker inspect -f '{{.State.Running}}' omniflow-omniflow-1");
    // Never a plain copy of the live SQLite file.
    expect(block).toContain('omniflow admin backup "$snapshot"');
    expect(block).not.toContain("omniflow-data:/data");
    expect(block).toContain('rm -rf "$snapshot" "$snapshot.artifacts"');
    const tail = text.slice(text.indexOf("OK off-site"));
    expect(tail.indexOf('if [[ -n "$omniflow_failed" ]]')).toBeGreaterThan(-1);
    expect(tail.indexOf('if [[ -n "$omniflow_failed" ]]')).toBeLessThan(
      tail.indexOf("$HEARTBEAT.tmp"),
    );
  });

  // Runs the script's own OmniFlow block with a fake docker, whose container keeps its files in a directory.
  it.each([
    ["with the workflows' files", ["artifacts", "files"]],
    ["from an image that does not back them up yet", ["artifacts"]],
    ["without anything beside the database", []],
  ])("archives OmniFlow's snapshot %s and leaves nothing behind", (_name, parts) => {
    const r = backUpOmniflow(parts);
    expect(r.failed).toBe("");
    expect(r.archived).toEqual(["omniflow.db", ...parts.map((p) => `omniflow.db.${p}/x.txt`)]);
    expect(r.left).toEqual([]);
  });

  it("reports workflow files that could not be copied", () => {
    expect(backUpOmniflow(["files"], ".files").failed).toContain("copying the workflow files");
  });

  it("uses instance principal and never refers to stored credentials", () => {
    expect(text).toContain("--auth instance_principal");
    expect(text).not.toMatch(/password|secret|token|api[_-]?key/i);
  });

  it("only advances the heartbeat after a successful off-site upload", () => {
    const afterUpload = text.slice(text.indexOf("OK off-site"));
    expect(afterUpload).toContain("HEARTBEAT");
    expect(text.indexOf("HEARTBEAT.tmp")).toBeGreaterThan(text.indexOf("OK off-site"));
  });
});
