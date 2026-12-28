#!/usr/bin/env bash
# Second off-site copy of the nightly backup, at a provider other than OCI, so that losing the OCI
# account does not lose the server AND its backups.
#
# Each new archive is encrypted on this host with a PUBLIC key (gpg --encrypt), so the host can
# write the copy but can never read it back: the private key stays with the owner, offline.
# The encrypted file is then pushed with rclone to a remote the owner configured on this host.
#
# Setup (owner, once; nothing here creates accounts or credentials):
#   1. gpg --import backup-public.asc          (public key only)
#   2. rclone config                            (a remote for e.g. Hetzner Storage Box or Backblaze B2)
#   3. /opt/backups/offsite.env, mode 600, owned by the user that runs this script:
#        OFFSITE_GPG_RECIPIENT=<fingerprint (preferred), key id or e-mail of the public key>
#        OFFSITE_REMOTE=<rclone remote>:<bucket or folder>/nexora
#        OFFSITE_REMOTE_2=<another remote>:<bucket or folder>/nexora   (optional: the same copies again,
#                         meant for storage in another region and at another provider)
#   4. cron, after the nightly backup (03:00) and the Linegist dump (03:30):   0 4 * * * /opt/nexora/infrastructure/deployment/offsite-copy.sh >> /opt/backups/offsite.log 2>&1
#
# Three sources are copied: the platform archive, and (if the folder exists) the newest Linegist and CSPM database
# dumps, which those products' own crons write to LINEGIST_BACKUPS and CSPM_BACKUPS. They go to
# "$OFFSITE_REMOTE/linegist/" and "$OFFSITE_REMOTE/cspm/".
#
# Before anything is encrypted the recipient is checked and pinned: it must name exactly ONE public key in
# the keyring (two keys with the same e-mail would otherwise let gpg pick either), that key must be usable
# for encryption (not expired, not revoked), and its private half must NOT be on this host. Every archive
# is then encrypted to that key's full fingerprint, and the output is checked to be an OpenPGP message
# addressed to that key before it is uploaded. The config file is sourced, so it must not be writable by
# anyone but its owner.
#
# Idempotent: an archive already listed in the state file is skipped; the second remote has its own state
# file ("$STATE.2-<checksum of its address>"), so a remote that was down catches up by itself. One remote failing does not stop the
# other, but the run then exits non-zero and does not advance the heartbeat.
set -euo pipefail

CONFIG="${OFFSITE_CONFIG:-/opt/backups/offsite.env}"
ARCHIVES="${OFFSITE_ARCHIVES:-/opt/backups/archives}"
STATE="${OFFSITE_STATE:-/opt/backups/offsite-copied.txt}"
HEARTBEAT="${OFFSITE_HEARTBEAT:-/opt/backups/heartbeat/offsite-last-success}"
LINEGIST_BACKUPS="${OFFSITE_LINEGIST_BACKUPS:-/home/opc/linegist-backups}"
CSPM_BACKUPS="${OFFSITE_CSPM_BACKUPS:-/opt/backups/cspm}"

fail() {
  echo "$(date -u) OFFSITE FAILED: $1" >&2
  exit 1
}

[[ -r "$CONFIG" ]] || fail "$CONFIG is missing; see the setup notes at the top of this script"
# The file is sourced (run as shell code), so whoever can write it runs code as this user.
[[ -O "$CONFIG" ]] || fail "$CONFIG must be owned by $(id -un)"
[[ -z "$(find "$CONFIG" -maxdepth 0 -perm /022)" ]] \
  || fail "$CONFIG is writable by group or others; chmod 600 it"
# shellcheck source=/dev/null
source "$CONFIG"
[[ -n "${OFFSITE_GPG_RECIPIENT:-}" ]] || fail "OFFSITE_GPG_RECIPIENT is not set in $CONFIG"
[[ -n "${OFFSITE_REMOTE:-}" ]] || fail "OFFSITE_REMOTE is not set in $CONFIG"
command -v gpg >/dev/null || fail "gpg is not installed"
command -v rclone >/dev/null || fail "rclone is not installed"

# Resolve the recipient to exactly one public key and pin its fingerprint.
recipient="${OFFSITE_GPG_RECIPIENT// /}"
listing="$(gpg --batch --with-colons --fixed-list-mode --list-keys -- "$recipient" 2>/dev/null)" \
  || fail "no public key for $OFFSITE_GPG_RECIPIENT in the keyring; gpg --import it first"
keys="$(printf '%s\n' "$listing" | grep -c '^pub:' || true)"
[[ "$keys" == 1 ]] \
  || fail "$OFFSITE_GPG_RECIPIENT matches $keys public keys; set OFFSITE_GPG_RECIPIENT to the full fingerprint"
# Field 12 of the pub line: an upper-case E means the key as a whole can encrypt right now
# (gpg leaves it out for an expired or revoked key, or one with no valid encryption subkey).
[[ "$(printf '%s\n' "$listing" | awk -F: '$1 == "pub" { print $12 }')" == *E* ]] \
  || fail "the key for $OFFSITE_GPG_RECIPIENT cannot encrypt (expired, revoked or no encryption subkey)"
OFFSITE_FPR="$(printf '%s\n' "$listing" | awk -F: '$1 == "fpr" { print $10; exit }')"
[[ "$OFFSITE_FPR" =~ ^[0-9A-F]{40}([0-9A-F]{24})?$ ]] || fail "could not read the fingerprint of $OFFSITE_GPG_RECIPIENT"
# The design promise is that this host cannot read its own off-site copies.
if gpg --batch --with-colons --list-secret-keys -- "$OFFSITE_FPR" >/dev/null 2>&1; then
  fail "the private key $OFFSITE_FPR is on this host; remove it (keep it offline), the copies must not be readable here"
fi
# Key ids the encrypted output may be addressed to: the primary key and its subkeys (long ids).
OFFSITE_KEYIDS="$(printf '%s\n' "$listing" | awk -F: '$1 == "pub" || $1 == "sub" { print $5 }')"

# copy_latest <dir> <glob> <remote subfolder or empty> <required: 1|0>
# Runs in a subshell so one source failing cannot stop the other from being copied.
copy_latest() {
  local dir="$1" glob="$2" sub="$3" required="$4" latest name
  latest="$(find "$dir" -maxdepth 1 -name "$glob" 2>/dev/null | sort | tail -1)"
  if [[ -z "$latest" ]]; then
    [[ "$required" == 1 ]] && fail "no archive found in $dir"
    echo "$(date -u) OFFSITE skipped: nothing matching $glob in $dir"
    return 0
  fi
  name="$(basename "$latest")"
  if grep -qxF "${sub:+$sub/}$name" "$STATE"; then
    echo "$(date -u) OFFSITE skipped: $name already copied"
    return 0
  fi

  local encrypted target sent remote_size
  work="$(mktemp -d)"   # global on purpose: the EXIT trap runs after this function has returned
  trap 'rm -rf "$work"' EXIT
  encrypted="$work/$name.gpg"
  target="$OFFSITE_REMOTE/${sub:+$sub/}$name.gpg"

  # --encrypt with a recipient: public-key only, no passphrase on this host, no way to decrypt here.
  # The recipient is the pinned fingerprint (so --trust-model always cannot pick a look-alike key) and
  # --no-encrypt-to drops any extra recipient a gpg.conf on this host might add. The archives are
  # already gzip-compressed, so gpg's own compression would only cost CPU.
  gpg --batch --yes --trust-model always --no-encrypt-to --compress-algo none \
    --encrypt --recipient "$OFFSITE_FPR" \
    --output "$encrypted" "$latest" || fail "encryption failed"

  # Never upload something that is not ciphertext for our key: an empty file, or plaintext from a
  # misbehaving gpg wrapper, would otherwise be uploaded and recorded as a good copy.
  [[ -s "$encrypted" ]] || fail "encryption produced an empty file"
  local addressed
  addressed="$(gpg --batch --list-packets -- "$encrypted" 2>/dev/null \
    | sed -n 's/.*pubkey enc packet:.* keyid \([0-9A-Fa-f]*\).*/\1/p' | tr 'a-f' 'A-F')" || true
  [[ -n "$addressed" ]] || fail "the encrypted file is not an OpenPGP message for a public key"
  local id
  while read -r id; do
    grep -qxF "$id" <<<"$OFFSITE_KEYIDS" || fail "the encrypted file is addressed to an unexpected key $id"
  done <<<"$addressed"

  # Send every file as one single upload. The storage policy lets this host create and inspect objects,
  # not start multipart uploads, and rclone switches to those from --multi-thread-cutoff (256 MiB) on,
  # whatever the upload cutoff says. The cutoffs cover S3 and Oracle remotes whose config sets none.
  # One single upload can hold at most 5 GiB.
  RCLONE_S3_UPLOAD_CUTOFF=5Gi RCLONE_OOS_UPLOAD_CUTOFF=5Gi \
    rclone copyto --multi-thread-streams 0 "$encrypted" "$target" || fail "upload failed"

  # Trust but verify: the remote copy must have the size of what was sent.
  sent="$(wc -c < "$encrypted" | tr -d ' ')"
  remote_size="$(rclone size --json "$target" | sed -n 's/.*"bytes":\([0-9]*\).*/\1/p')"
  [[ "$sent" == "$remote_size" ]] || fail "size mismatch after upload (sent $sent, remote ${remote_size:-unknown})"

  echo "${sub:+$sub/}$name" >> "$STATE" || fail "cannot record the completed copy in $STATE"
  echo "$(date -u) OFFSITE OK ${sub:+$sub/}$name -> $OFFSITE_REMOTE ($sent bytes, encrypted to $OFFSITE_FPR)"
}

status=0
# copy_all <remote> <state file>: every source to one remote.
copy_all() {
  OFFSITE_REMOTE="$1" STATE="$2"
  touch "$STATE"
  ( copy_latest "$ARCHIVES" 'platform-backup-*.tar.gz' "" 1 ) || status=1
  ( copy_latest "$LINEGIST_BACKUPS" 'linegist-*.sql.gz' "linegist" 0 ) || status=1
  ( copy_latest "$CSPM_BACKUPS" 'cspm-*.sql.gz' "cspm" 0 ) || status=1
}
first_state="$STATE"
copy_all "$OFFSITE_REMOTE" "$first_state"
if [[ -n "${OFFSITE_REMOTE_2:-}" ]]; then
  # The state file is tied to the destination, so pointing remote 2 at a new bucket starts from nothing.
  copy_all "$OFFSITE_REMOTE_2" "$first_state.2-$(printf '%s' "$OFFSITE_REMOTE_2" | cksum | cut -d' ' -f1)"
fi

# Nothing new to copy is not success: if the nightly backup stopped, the copies are getting old.
if [[ "$status" == 0 && -z "$(find "$ARCHIVES" -maxdepth 1 -name 'platform-backup-*.tar.gz' -mmin -1560)" ]]; then
  echo "$(date -u) OFFSITE FAILED: the newest platform archive is more than 26 hours old" >&2
  status=1
fi

if [[ "$status" == 0 ]]; then
  mkdir -p "$(dirname "$HEARTBEAT")"
  # The time of the backup that was copied, not of this run: a run that skips an already copied archive
  # must not make the copy look newer than it is.
  newest="$(find "$ARCHIVES" -maxdepth 1 -name 'platform-backup-*.tar.gz' | sort | tail -1)"
  date -u -r "$newest" +%s > "$HEARTBEAT"
fi
exit "$status"
