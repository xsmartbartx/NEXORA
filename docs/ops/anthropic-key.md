# Anthropic API key

Console's Growth AI drafts call Claude through `@nexora/ai-relay` with
`GATEWAY_UPSTREAM_API_KEY` from `infrastructure/docker/.env.prod`. Without it the
draft action answers "Upstream provider not configured".

## Check that it is set and works (prints no secret)

On the host, from `/opt/nexora/infrastructure/docker`:

```bash
k=$(grep -E '^GATEWAY_UPSTREAM_API_KEY=' .env.prod | cut -d= -f2- | sed 's/[[:space:]]#.*//' | tr -d "\"' ")
if [ -z "$k" ]; then echo "BRAK KLUCZA"; else
  # The key goes to curl on stdin (-K -), never in its arguments, so `ps` cannot show it.
  printf 'header = "x-api-key: %s"\nheader = "anthropic-version: 2023-06-01"\n' "$k" \
    | curl -s -o /dev/null -w 'HTTP %{http_code}\n' -K - https://api.anthropic.com/v1/models
fi; unset k
```

- `HTTP 200`: the key works.
- `HTTP 401`: the key is revoked or wrong; make a new one.
- `BRAK KLUCZA`: it is not set.

Then check that the running containers have the same key as `.env.prod`. Each line prints
`same`, `different` (a stale container after a failed deploy), `missing` (the container has no
key) or `not running` (the check itself failed):

```bash
k=$(grep -E '^GATEWAY_UPSTREAM_API_KEY=' .env.prod | cut -d= -f2- | sed 's/[[:space:]]#.*//' | tr -d "\"' ")
want=$(printf %s "$k" | sha256sum); unset k
empty=$(printf '' | sha256sum)
for svc in console gateway; do
  if have=$(set -o pipefail; sudo docker compose --env-file .env.prod -f docker-compose.prod.yml \
      exec -T "$svc" sh -c 'printf %s "$GATEWAY_UPSTREAM_API_KEY"' 2>/dev/null | sha256sum); then
    case "$have" in
      "$empty") echo "$svc: missing" ;;
      "$want") echo "$svc: same" ;;
      *) echo "$svc: different" ;;
    esac
  else
    echo "$svc: not running"
  fi
done
```

## Make a new key

1. Anthropic Console → Settings → API keys → Create key (name it `nexora-prod`).
2. On the host, edit `.env.prod` (mode 600) and set `GATEWAY_UPSTREAM_API_KEY=<key>`.
   Do not paste it into a chat, a commit or a shell history you share.
3. `/opt/nexora/infrastructure/deployment/deploy.sh nexora console gateway` (the legacy
   `gateway` container is unrouted but still holds the key; refresh it so a rollback to it
   does not run on a revoked key). Go on only if it exits without an error, then run both
   checks above: `HTTP 200`, `console: same` and `gateway: same`.
4. Only then revoke the old key in the Anthropic Console.
