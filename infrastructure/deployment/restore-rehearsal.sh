#!/usr/bin/env bash
# Full-data restore rehearsal: restores every Postgres dump of the newest archive into
# throwaway containers (NeuraWall and CodeReviewer run PostgreSQL 17, the others 16), never touching production,
# checks OmniFlow's SQLite snapshot (needs python3), and prints per-database timings (the measured restore time for each). Run it on the host; it
# needs about twice the archive size in free disk and, for NeuraWall, around 7 minutes.
#
# Exits 1 when any database restored with errors, came back without tables, or is missing from the
# archive. For an archive from before a product joined the backup, set REHEARSAL_ALLOW_MISSING=1.
#
# Usage: restore-rehearsal.sh [archive.tar.gz]   (default: newest in /opt/backups/archives)
# With an archive it runs on any machine with Docker, for example on a copy fetched from the off-site
# storage and decrypted on the owner's own machine: that proves the copy AND the key, not just the file.
set -euo pipefail
archive="${1:-$(ls -1t /opt/backups/archives/platform-backup-*.tar.gz | head -1)}"
[[ -f "$archive" ]] || { echo "FAIL: archive not found: $archive"; exit 1; }
work="$(mktemp -d)"
names=()
cleanup() {
  for n in "${names[@]}"; do docker rm -f -v "$n" >/dev/null 2>&1 || true; done
  rm -rf "$work"
}
trap cleanup EXIT
t0=$(date +%s)
failed=0
missing=""
echo "archive: $(basename "$archive") $(du -h "$archive" | cut -f1)"
tar xzf "$archive" -C "$work"
echo "extracted in $(( $(date +%s) - t0 ))s"

restore() { # db image
  local db="$1" image="$2" name="rehearsal-$1-$$" t code=0
  names+=("$name")
  t=$(date +%s)
  docker run -d --name "$name" -e POSTGRES_PASSWORD=rehearsal "$image" >/dev/null
  # Over TCP: while the image initialises it runs a temporary server that answers on the socket only,
  # and then stops it, so a socket check can pass moments before the connection is refused.
  for _ in $(seq 1 60); do docker exec "$name" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break; sleep 1; done
  docker exec "$name" createdb -U postgres "$db"
  docker cp "$work/$db-postgres.dump" "$name:/tmp/$db.dump"
  docker exec "$name" pg_restore -U postgres -d "$db" --no-owner --no-privileges "/tmp/$db.dump" 2>"$work/$db.err" || code=$?
  local tables rows errors
  tables=$(docker exec "$name" psql -U postgres -d "$db" -Atc "select count(*) from information_schema.tables where table_schema='public'")
  rows=$(docker exec "$name" psql -U postgres -d "$db" -Atc "select coalesce(sum(n_live_tup),0)::bigint from pg_stat_user_tables")
  errors=$(grep -c -i error "$work/$db.err" || true)
  echo "$db ($image): ${tables} tables, ~${rows} rows, $(( $(date +%s) - t ))s, errors: ${errors}, pg_restore exit: ${code}"
  if [[ "$errors" != "0" ]]; then head -c 400 "$work/$db.err"; echo; fi
  if [[ "$errors" != "0" || "$tables" == "0" || "$code" != "0" ]]; then failed=1; fi
}

restore nexora postgres:16-alpine
restore vigilo postgres:16-alpine
restore neurawall postgres:17-alpine
# Archives from before CodeReviewer was added to the nightly backup do not have its dump.
if [[ -f "$work/codereviewer-postgres.dump" ]]; then
  restore codereviewer postgres:17-alpine
else
  echo "codereviewer: not in this archive"
  missing+=" codereviewer"
fi
# Likewise for archives from before Prism joined it.
if [[ -f "$work/prism-postgres.dump" ]]; then
  restore prism postgres:16-alpine
else
  echo "prism: not in this archive"
  missing+=" prism"
fi
# And from before AUREX and Gateway joined it.
if [[ -f "$work/aurex-postgres.dump" ]]; then
  restore aurex postgres:17-alpine
else
  echo "aurex: not in this archive"
  missing+=" aurex"
fi
if [[ -f "$work/gateway-postgres.dump" ]]; then
  restore gateway postgres:16-alpine
else
  echo "gateway: not in this archive"
  missing+=" gateway"
fi
for f in neurawall-data.tar.gz vigilo-minio.tar.gz prism-data.tar.gz; do
  if [[ -f "$work/$f" ]]; then
    echo "$f: $(tar tzf "$work/$f" | wc -l) entries"
  else
    echo "$f: not in this archive"
  fi
done
# OmniFlow is SQLite: its snapshot is opened and checked instead of restored into a server.
if [[ -f "$work/omniflow-data.tar.gz" ]]; then
  mkdir "$work/omniflow"
  tar xzf "$work/omniflow-data.tar.gz" -C "$work/omniflow"
  verdict="$(python3 - "$work/omniflow/omniflow.db" 2>&1 <<'PY' || true
import sqlite3, sys
db = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
tables = db.execute("select count(*) from sqlite_master where type = 'table'").fetchone()[0]
print(db.execute("pragma integrity_check").fetchone()[0], tables)
PY
)"
  echo "omniflow (SQLite): integrity and tables: ${verdict:0:200}"
  [[ "$verdict" =~ ^ok\ [1-9] ]] || failed=1
  # What file-* steps wrote: the default workspace's files and the customers'.
  files="$work/omniflow/omniflow.db.files"
  if [[ ! -e "$files" ]]; then
    echo "omniflow files: not in this archive (made by an OmniFlow image from before they were included)"
  elif [[ -d "$files/default" && -d "$files/workspaces" ]]; then
    echo "omniflow files: $(find "$files" -type f | wc -l | tr -d ' ')"
  else
    echo "omniflow files: incomplete, default/ or workspaces/ is missing"
    failed=1
  fi
else
  echo "omniflow: not in this archive"
  missing+=" omniflow"
fi
echo "TOTAL: $(( $(date +%s) - t0 ))s"
if [[ -n "$missing" && "${REHEARSAL_ALLOW_MISSING:-}" != "1" ]]; then
  echo "REHEARSAL INCOMPLETE: not in this archive:$missing"
  failed=1
fi
[[ "$failed" -eq 0 ]] && echo "REHEARSAL PASSED" || { echo "REHEARSAL FAILED"; exit 1; }
