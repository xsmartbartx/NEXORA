import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "offsite-copy.sh");
const text = readFileSync(script, "utf8");

const FPR = "0123456789ABCDEF0123456789ABCDEF01234567";
const SUBKEY = "FEDCBA9876543210";

type HostOpts = {
  config?: string | null;
  configMode?: number;
  failRclone?: boolean;
  shortUpload?: boolean;
  /** how many public keys the recipient matches (default 1) */
  keys?: number;
  /** field 12 of the pub line (default "scESC": can encrypt) */
  caps?: string;
  /** the private key is on the host */
  secret?: boolean;
  /** the key id the "encrypted" output claims to be addressed to (default SUBKEY) */
  addressedTo?: string;
  /** gpg writes the plaintext instead of ciphertext */
  plaintextOut?: boolean;
  /** configure OFFSITE_REMOTE_2: "ok" works, "down" points at a folder that does not exist */
  second?: "ok" | "down";
};

// A throwaway host: fake gpg and rclone on PATH that record how they were called, a fake
// archive directory, and a remote that is just a local folder.
function host(opts: HostOpts = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), "offsite-"));
  const bin = path.join(root, "bin");
  const remote = path.join(root, "remote");
  const archives = path.join(root, "archives");
  const linegist = path.join(root, "linegist-backups");
  const cspm = path.join(root, "cspm-backups");
  const remote2 = path.join(root, "remote2");
  if (opts.second === "ok") mkdirSync(remote2);
  for (const dir of [bin, remote, archives]) mkdirSync(dir, { recursive: true });
  const calls = path.join(root, "calls.log");

  const pubLines = Array.from({ length: opts.keys ?? 1 }, (_, i) =>
    [
      `pub:u:255:22:${FPR.slice(-16)}:1700000000:::u:::${opts.caps ?? "scESC"}:::::ed25519:::0:`,
      `fpr:::::::::${i === 0 ? FPR : FPR.replace("0123", "9999")}:`,
      "uid:u::::1700000000::HASH::Backup <backup@example.test>::::::::::0:",
      `sub:u:255:18:${SUBKEY}:1700000000::::::e:::::cv25519::`,
      `fpr:::::::::AAAAAAAAAAAAAAAAAAAAAAAA${SUBKEY}:`,
    ].join("\n"),
  ).join("\n");

  writeFileSync(
    path.join(bin, "gpg"),
    `#!/usr/bin/env bash
case " $* " in
  *" --list-keys "*) ${(opts.keys ?? 1) === 0 ? "exit 2" : `printf '%s\\n' '${pubLines}'`}; exit 0 ;;
  *" --list-secret-keys "*) ${opts.secret ? "exit 0" : "exit 2"} ;;
  *" --list-packets "*)
    # only the fake ciphertext (it starts with ENC:) parses as an OpenPGP message
    [[ "$(head -c 4 "\${@: -1}")" == "ENC:" ]] || { echo "gpg: no valid OpenPGP data found." >&2; exit 2; }
    echo "# off=0 ctb=84 tag=1 hlen=2 plen=94"
    echo ":pubkey enc packet: version 3, algo 18, keyid ${opts.addressedTo ?? SUBKEY}"
    echo "	data: [263 bits]"; exit 0 ;;
esac
echo "gpg $*" >> "${calls}"
out=""; prev=""
for a in "$@"; do [[ "$prev" == "--output" ]] && out="$a"; prev="$a"; done
last="\${@: -1}"
${opts.plaintextOut ? `cat "$last" > "$out"` : `{ printf 'ENC:'; cat "$last"; } > "$out"`}
`,
  );
  writeFileSync(
    path.join(bin, "rclone"),
    `#!/usr/bin/env bash
echo "rclone $*" >> "${calls}"
case "$1" in
  copyto)
    echo "cutoffs $RCLONE_S3_UPLOAD_CUTOFF $RCLONE_OOS_UPLOAD_CUTOFF" >> "${calls}"
    shift 2  # --multi-thread-streams 0; now $2 is the file and $3 the target
    ${opts.failRclone ? "exit 3" : ""}
    ${opts.shortUpload ? 'head -c 3 "$2" > "${3#remote:}"' : 'cp "$2" "${3#remote:}"'}
    ;;
  size) printf '{"count":1,"bytes":%s}' "$(wc -c < "\${3#remote:}" | tr -d ' ')" ;;
esac
`,
  );
  chmodSync(path.join(bin, "gpg"), 0o755);
  chmodSync(path.join(bin, "rclone"), 0o755);

  const config = path.join(root, "offsite.env");
  if (opts.config !== null) {
    writeFileSync(
      config,
      opts.config ??
        `OFFSITE_GPG_RECIPIENT=backup@example.test\nOFFSITE_REMOTE=remote:${remote}\n${opts.second ? `OFFSITE_REMOTE_2=remote:${remote2}\n` : ""}`,
    );
    chmodSync(config, opts.configMode ?? 0o600);
  }
  writeFileSync(path.join(archives, "platform-backup-20261001T030000Z.tar.gz"), "old");
  writeFileSync(path.join(archives, "platform-backup-20261002T030000Z.tar.gz"), "newest archive");

  const state = path.join(root, "copied.txt");
  const heartbeat = path.join(root, "hb", "offsite-last-success");
  const run = () =>
    spawnSync("bash", [script], {
      encoding: "utf8",
      env: {
        PATH: `${bin}:${process.env.PATH ?? ""}`,
        OFFSITE_CONFIG: config,
        OFFSITE_ARCHIVES: archives,
        OFFSITE_STATE: state,
        OFFSITE_HEARTBEAT: heartbeat,
        OFFSITE_LINEGIST_BACKUPS: linegist,
        OFFSITE_CSPM_BACKUPS: cspm,
      },
    });
  const log = () => (existsSync(calls) ? readFileSync(calls, "utf8") : "");
  return { run, log, config, remote, remote2, state, heartbeat, archives, linegist, cspm };
}

describe("offsite-copy.sh", () => {
  it("is valid bash and stops on any error", () => {
    expect(spawnSync("bash", ["-n", script]).status).toBe(0);
    expect(text).toContain("set -euo pipefail");
  });

  it("encrypts the newest archive with a public key and uploads only the encrypted file", () => {
    const h = host();
    const r = h.run();
    expect(r.status).toBe(0);
    // encrypted to the pinned fingerprint, not to the e-mail written in the config
    expect(h.log()).toMatch(new RegExp(`gpg .*--no-encrypt-to .*--encrypt --recipient ${FPR} `));
    expect(r.stdout).toContain(`encrypted to ${FPR}`);
    const uploaded = readFileSync(
      path.join(h.remote, "platform-backup-20261002T030000Z.tar.gz.gpg"),
      "utf8",
    );
    expect(uploaded).toBe("ENC:newest archive");
    expect(existsSync(path.join(h.remote, "platform-backup-20261001T030000Z.tar.gz.gpg"))).toBe(
      false,
    );
    expect(readFileSync(h.state, "utf8")).toContain("platform-backup-20261002T030000Z.tar.gz");
    expect(existsSync(h.heartbeat)).toBe(true);
  });

  it("uploads in one piece: multipart uploads are switched off for every copy", () => {
    const h = host({ second: "ok" });
    expect(h.run().status).toBe(0);
    const uploads = h.log().match(/^rclone copyto .*$/gm) ?? [];
    expect(uploads).toHaveLength(2);
    for (const call of uploads) expect(call).toContain("copyto --multi-thread-streams 0 ");
    expect(h.log().match(/^cutoffs 5Gi 5Gi$/gm)).toHaveLength(2);
  });

  it("never gives the host a way to decrypt: no passphrase, no --decrypt, no secret key use", () => {
    expect(text).not.toMatch(/--decrypt|--passphrase|--symmetric|--export-secret|gpg -d/);
    // the only secret-key operation is the check that the private key is NOT on the host
    expect(text.match(/secret-key/g)).toHaveLength(1);
    expect(text).toContain("--encrypt --recipient");
  });

  it("copies each archive once: a second run skips it and does not call gpg or rclone again", () => {
    const h = host();
    h.run();
    const before = h.log();
    const r = h.run();
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("already copied");
    expect(h.log()).toBe(before);
  });

  it("dates the heartbeat by the copied archive, so repeated runs cannot keep an old copy fresh", () => {
    const h = host();
    const made = Math.floor(Date.now() / 1000) - 25 * 3600;
    for (const f of readdirSync(h.archives)) utimesSync(path.join(h.archives, f), made, made);
    for (let i = 0; i < 2; i++) {
      expect(h.run().status).toBe(0);
      expect(readFileSync(h.heartbeat, "utf8").trim()).toBe(String(made));
    }
  });

  it("does not report success when the nightly backup has stopped producing archives", () => {
    const h = host();
    h.run();
    writeFileSync(h.heartbeat, "1");
    const old = Date.now() / 1000 - 27 * 3600;
    for (const f of readdirSync(h.archives)) utimesSync(path.join(h.archives, f), old, old);
    const r = h.run();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("more than 26 hours old");
    expect(readFileSync(h.heartbeat, "utf8")).toBe("1");
  });

  it.each([
    ["no config file", { config: null }, /is missing/],
    ["no recipient", { config: "OFFSITE_REMOTE=remote:x\n" }, /OFFSITE_GPG_RECIPIENT/],
    ["no remote", { config: "OFFSITE_GPG_RECIPIENT=a@b\n" }, /OFFSITE_REMOTE/],
  ])("fails with a clear message and no upload when there is %s", (_n, opts, message) => {
    const h = host(opts);
    const r = h.run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(message);
    expect(h.log()).toBe("");
    expect(existsSync(h.heartbeat)).toBe(false);
  });

  it.each([
    ["the recipient matches no public key", { keys: 0 }, /no public key for backup@example\.test/],
    [
      "the recipient matches two public keys",
      { keys: 2 },
      /matches 2 public keys.*full fingerprint/,
    ],
    ["the key cannot encrypt (expired or revoked)", { caps: "sc" }, /cannot encrypt/],
    ["the private key is on the host", { secret: true }, /private key .* is on this host/],
    ["the config is writable by others", { configMode: 0o666 }, /writable by group or others/],
  ])("refuses to encrypt anything when %s", (_n, opts, message) => {
    const h = host(opts as HostOpts);
    const r = h.run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(message);
    expect(h.log()).toBe("");
    expect(readdirSync(h.remote)).toEqual([]);
    expect(existsSync(h.heartbeat)).toBe(false);
  });

  it.each([
    ["gpg wrote plaintext instead of ciphertext", { plaintextOut: true }, /not an OpenPGP message/],
    [
      "the output is addressed to another key",
      { addressedTo: "1111111111111111" },
      /unexpected key 1111111111111111/,
    ],
  ])("does not upload or record the copy when %s", (_n, opts, message) => {
    const h = host(opts);
    const r = h.run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(message);
    expect(h.log()).not.toContain("rclone");
    expect(readdirSync(h.remote)).toEqual([]);
    expect(readFileSync(h.state, "utf8")).toBe("");
    expect(existsSync(h.heartbeat)).toBe(false);
  });

  it("a failed upload exits non-zero, records nothing and does not advance the heartbeat", () => {
    const h = host({ failRclone: true });
    const r = h.run();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("upload failed");
    expect(existsSync(h.heartbeat)).toBe(false);
    expect(readFileSync(h.state, "utf8")).toBe("");
  });

  it("a truncated upload (size mismatch) is a failure, not a success", () => {
    const h = host({ shortUpload: true });
    const r = h.run();
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("size mismatch");
    expect(existsSync(h.heartbeat)).toBe(false);
    expect(readFileSync(h.state, "utf8")).toBe("");
  });

  it("also copies the newest Linegist dump into a linegist/ folder, once", () => {
    const h = host();
    mkdirSync(h.linegist, { recursive: true });
    writeFileSync(path.join(h.linegist, "linegist-20261001T033000Z.sql.gz"), "old dump");
    writeFileSync(path.join(h.linegist, "linegist-20261002T033000Z.sql.gz"), "new dump");
    mkdirSync(path.join(h.remote, "linegist"), { recursive: true });
    const r = h.run();
    expect(r.status).toBe(0);
    expect(
      readFileSync(path.join(h.remote, "linegist", "linegist-20261002T033000Z.sql.gz.gpg"), "utf8"),
    ).toBe("ENC:new dump");
    expect(
      existsSync(path.join(h.remote, "linegist", "linegist-20261001T033000Z.sql.gz.gpg")),
    ).toBe(false);
    expect(readFileSync(h.state, "utf8")).toContain("linegist/linegist-20261002T033000Z.sql.gz");
    const before = h.log();
    expect(h.run().stdout).toContain("already copied");
    expect(h.log()).toBe(before);
  });

  it("also copies the newest CSPM dump into a cspm/ folder", () => {
    const h = host();
    mkdirSync(h.cspm, { recursive: true });
    writeFileSync(path.join(h.cspm, "cspm-20261002T032000Z-1.sql.gz"), "cspm dump");
    mkdirSync(path.join(h.remote, "cspm"), { recursive: true });
    expect(h.run().status).toBe(0);
    expect(
      readFileSync(path.join(h.remote, "cspm", "cspm-20261002T032000Z-1.sql.gz.gpg"), "utf8"),
    ).toBe("ENC:cspm dump");
  });

  const newest = "platform-backup-20261002T030000Z.tar.gz";

  const secondState = (state: string) => {
    const name = readdirSync(path.dirname(state)).find((f) => f.startsWith("copied.txt.2-"));
    return path.join(path.dirname(state), name ?? "missing");
  };

  it("copies again when the second remote is pointed at a new bucket", () => {
    const h = host({ second: "ok" });
    h.run();
    const replacement = `${h.remote2}-new`;
    mkdirSync(replacement);
    writeFileSync(h.config, readFileSync(h.config, "utf8").replace(h.remote2, replacement));
    expect(h.run().status).toBe(0);
    expect(existsSync(path.join(replacement, `${newest}.gpg`))).toBe(true);
  });

  it("copies to the second remote as well, each remote with its own record", () => {
    const h = host({ second: "ok" });
    expect(h.run().status).toBe(0);
    for (const remote of [h.remote, h.remote2]) {
      expect(readFileSync(path.join(remote, `${newest}.gpg`), "utf8")).toBe("ENC:newest archive");
    }
    expect(readFileSync(h.state, "utf8")).toContain(newest);
    expect(readFileSync(secondState(h.state), "utf8")).toContain(newest);
    expect(existsSync(h.heartbeat)).toBe(true);
  });

  it("fails without a heartbeat when only the second remote is down, then catches up", () => {
    const h = host({ second: "down" });
    expect(h.run().status).toBe(1);
    expect(existsSync(path.join(h.remote, `${newest}.gpg`))).toBe(true);
    expect(readFileSync(secondState(h.state), "utf8")).toBe("");
    expect(existsSync(h.heartbeat)).toBe(false);

    mkdirSync(h.remote2);
    expect(h.run().status).toBe(0);
    expect(existsSync(path.join(h.remote2, `${newest}.gpg`))).toBe(true);
    expect(existsSync(h.heartbeat)).toBe(true);
  });

  it("a missing Linegist folder is skipped, not an error", () => {
    const h = host();
    const r = h.run();
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("nothing matching");
  });

  it("a failing Linegist upload still lets the platform archive copy, but the run fails and the heartbeat stays", () => {
    const h = host();
    mkdirSync(h.linegist, { recursive: true });
    writeFileSync(path.join(h.linegist, "linegist-20261002T033000Z.sql.gz"), "new dump");
    // remote/linegist does not exist, so the fake rclone cannot write there
    const r = h.run();
    expect(r.status).toBe(1);
    expect(existsSync(path.join(h.remote, "platform-backup-20261002T030000Z.tar.gz.gpg"))).toBe(
      true,
    );
    expect(existsSync(h.heartbeat)).toBe(false);
  });
});
