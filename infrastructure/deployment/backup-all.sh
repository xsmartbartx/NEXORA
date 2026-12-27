#!/usr/bin/env bash
# Nightly backup of every stateful thing on this server: Vigilo's Postgres
# and MinIO evidence volume, NEXORA's Postgres, NeuraWall's Postgres plus its
# data volume (holds the bundle-signing key every enrolled node trusts),
# CodeReviewer's Postgres (its pg-boss review queue lives in the same database),
# Prism's Postgres plus its data volume (the Parquet dataset versions and uploads), AUREX's and Gateway's Postgres,
# and OmniFlow's SQLite database with its stored step outputs and the files its workflows wrote.
# Uses `docker exec` directly rather than `docker compose exec`, so it doesn't
# depend on any stack's .env being loadable.
#
# Each archive is kept here for 14 days and copied off-site to OCI Object
# Storage (bucket $BUCKET), authenticated as this instance via instance
# principal — no credentials on disk. The server may only create objects
# there, not delete them; expiry is the bucket's own lifecycle rule, so a
# compromised host cannot wipe the off-site copies.
set -euo pipefail

BUCKET=nexora-backups
HEARTBEAT=/opt/backups/heartbeat/last-success
dest=/opt/backups/archives
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
archive="$dest/platform-backup-$stamp.tar.gz"
object="platform/$(basename "$archive")"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# Expire old archives first: if the disk is nearly full of them, the new archive must be able to
# be written (a failed tar under `set -e` would otherwise stop before any space was reclaimed).
find "$dest" -name 'platform-backup-*.tar.gz' -mtime +14 -delete

# Docker silently creates an empty volume for a name that does not exist, and an archive of an
# empty volume would look like a success. A missing volume must fail the backup instead.
for volume in neurawall_cpdata vigilo-self-host_vigilo_self_host_minio_data; do
  docker volume inspect "$volume" >/dev/null 2>&1 || {
    echo "$(date -u) FAILED: volume $volume does not exist, nothing was backed up" >&2
    exit 1
  }
done

docker exec vigilo-self-host-postgres-1 pg_dump -U vigilo -d vigilo -Fc > "$work/vigilo-postgres.dump"
docker exec nexora-postgres-1 pg_dump -U postgres -d nexora -Fc > "$work/nexora-postgres.dump"
docker exec neurawall-postgres-1 pg_dump -U neurawall -d neurawall -Fc > "$work/neurawall-postgres.dump"
docker exec codereviewer-postgres-1 pg_dump -U codereviewer -d codereviewer -Fc > "$work/codereviewer-postgres.dump"
docker run --rm \
  -v neurawall_cpdata:/data:ro \
  -v "$work:/backup" \
  alpine tar czf /backup/neurawall-data.tar.gz -C /data .
docker run --rm \
  -v vigilo-self-host_vigilo_self_host_minio_data:/data:ro \
  -v "$work:/backup" \
  alpine tar czf /backup/vigilo-minio.tar.gz -C /data .

# Prism (ADR-0016) is an independently run product whose rollback is `docker compose down`, so a stopped
# Prism must not cost every other product its backup. Its dump and data volume are taken when its stack
# is running; otherwise, or if either step fails, the archive is still written and uploaded without them,
# and the run then fails at the end without advancing the heartbeat, so the uptime alert still fires.
prism_failed=""
if [[ "$(docker inspect -f '{{.State.Running}}' prism-postgres-1 2>/dev/null)" == "true" ]] \
    && docker volume inspect prism_data >/dev/null 2>&1; then
  docker exec prism-postgres-1 pg_dump -U prism -d prism -Fc > "$work/prism-postgres.dump" \
    || prism_failed="pg_dump of prism-postgres-1 failed"
  docker run --rm \
    -v prism_data:/data:ro \
    -v "$work:/backup" \
    alpine tar czf /backup/prism-data.tar.gz -C /data . \
    || prism_failed="${prism_failed:+$prism_failed; }archive of prism_data failed"
else
  prism_failed="prism-postgres-1 is not running or volume prism_data does not exist"
fi
if [[ -n "$prism_failed" ]]; then
  rm -f "$work/prism-postgres.dump" "$work/prism-data.tar.gz"
  echo "$(date -u) PRISM SKIPPED: $prism_failed"
fi

# AUREX is independently run too, so it is handled like Prism: a stopped AUREX skips only its own dump and
# then fails the run without advancing the heartbeat. Its database is its only state; a restored dump works
# with the credentials the stack generates for itself.
aurex_failed=""
if [[ "$(docker inspect -f '{{.State.Running}}' aurex-db-1 2>/dev/null)" == "true" ]]; then
  docker exec aurex-db-1 pg_dump -U aurex -d aurex -Fc > "$work/aurex-postgres.dump" \
    || aurex_failed="pg_dump of aurex-db-1 failed"
else
  aurex_failed="aurex-db-1 is not running"
fi
if [[ -n "$aurex_failed" ]]; then
  rm -f "$work/aurex-postgres.dump"
  echo "$(date -u) AUREX SKIPPED: $aurex_failed"
fi

# Gateway: same handling. Its database holds the customers' gateway keys (hashed), request logs and provider
# credentials encrypted with CREDENTIAL_ENCRYPTION_KEY, which is only in the stack's env file: without that
# key a restored dump works, but the stored provider credentials cannot be read.
gateway_failed=""
if [[ "$(docker inspect -f '{{.State.Running}}' gateway-postgres-1 2>/dev/null)" == "true" ]]; then
  docker exec gateway-postgres-1 pg_dump -U postgres -d gateway -Fc > "$work/gateway-postgres.dump" \
    || gateway_failed="pg_dump of gateway-postgres-1 failed"
else
  gateway_failed="gateway-postgres-1 is not running"
fi
if [[ -n "$gateway_failed" ]]; then
  rm -f "$work/gateway-postgres.dump"
  echo "$(date -u) GATEWAY SKIPPED: $gateway_failed"
fi

# OmniFlow: same handling. It keeps everything in one SQLite file, which must not be copied while the server
# writes to it, so its own command takes a consistent snapshot, plus two directories beside it: `.artifacts`, the
# stored step outputs, if any, and `.files`, what file-* steps wrote (OmniFlow images from before it was added do not
# make it). They are removed from OmniFlow's volume afterwards. The snapshot does not hold OmniFlow's master key.
omniflow_failed=""
if [[ "$(docker inspect -f '{{.State.Running}}' omniflow-omniflow-1 2>/dev/null)" == "true" ]]; then
  snapshot="/data/backups/platform-$stamp.db"
  mkdir "$work/omniflow"
  if ! docker exec omniflow-omniflow-1 omniflow admin backup "$snapshot" >/dev/null; then
    omniflow_failed="snapshot of omniflow-omniflow-1 failed"
  elif ! docker cp "omniflow-omniflow-1:$snapshot" "$work/omniflow/omniflow.db" >/dev/null; then
    omniflow_failed="copying the snapshot out of omniflow-omniflow-1 failed"
  elif docker exec omniflow-omniflow-1 test -d "$snapshot.artifacts" \
      && ! docker cp "omniflow-omniflow-1:$snapshot.artifacts" "$work/omniflow/omniflow.db.artifacts" >/dev/null; then
    omniflow_failed="copying the step outputs out of omniflow-omniflow-1 failed"
  elif docker exec omniflow-omniflow-1 test -d "$snapshot.files" \
      && ! docker cp "omniflow-omniflow-1:$snapshot.files" "$work/omniflow/omniflow.db.files" >/dev/null; then
    omniflow_failed="copying the workflow files out of omniflow-omniflow-1 failed"
  elif ! tar czf "$work/omniflow-data.tar.gz" -C "$work/omniflow" .; then
    omniflow_failed="archive of the OmniFlow snapshot failed"
  fi
  docker exec omniflow-omniflow-1 rm -rf "$snapshot" "$snapshot.artifacts" "$snapshot.files" \
    || omniflow_failed="${omniflow_failed:+$omniflow_failed; }removing the snapshot from its volume failed"
  rm -rf "$work/omniflow"
else
  omniflow_failed="omniflow-omniflow-1 is not running"
fi
if [[ -n "$omniflow_failed" ]]; then
  echo "$(date -u) OMNIFLOW INCOMPLETE: $omniflow_failed"
fi

tar czf "$archive" -C "$work" .
echo "$(date -u) OK local $archive $(du -h "$archive" | cut -f1)"

# --no-multipart: above ~128 MiB the CLI switches to multipart upload, which the instance's policy
# (OBJECT_CREATE and OBJECT_INSPECT only, policy nexora-backups in OCI) does not allow. OCI then answers
# with a misleading BucketNotFound. Uploads of this size are fine as a single PUT (limit 50 GiB).
if oci os object put --auth instance_principal --bucket-name "$BUCKET" \
    --file "$archive" --name "$object" --no-overwrite --no-multipart \
    >/dev/null 2>"$work/upload.err"; then
  echo "$(date -u) OK off-site oci://$BUCKET/$object"
  if [[ -n "$prism_failed" ]]; then
    echo "$(date -u) FAILED: archive is missing Prism ($prism_failed); heartbeat not advanced"
    exit 1
  fi
  if [[ -n "$aurex_failed" ]]; then
    echo "$(date -u) FAILED: archive is missing AUREX ($aurex_failed); heartbeat not advanced"
    exit 1
  fi
  if [[ -n "$gateway_failed" ]]; then
    echo "$(date -u) FAILED: archive is missing Gateway ($gateway_failed); heartbeat not advanced"
    exit 1
  fi
  if [[ -n "$omniflow_failed" ]]; then
    echo "$(date -u) FAILED: OmniFlow backup problem ($omniflow_failed); heartbeat not advanced"
    exit 1
  fi
  # Only a fully successful run (local + off-site, every product) advances the heartbeat
  # that status.onenexora.com/api/backup serves to the uptime workflow.
  mkdir -p "$(dirname "$HEARTBEAT")"
  date -u +%s > "$HEARTBEAT.tmp" && mv "$HEARTBEAT.tmp" "$HEARTBEAT"
else
  echo "$(date -u) UPLOAD FAILED: $(grep -m1 -E '"(code|message)"' "$work/upload.err" || head -c 300 "$work/upload.err")"
  exit 1
fi
