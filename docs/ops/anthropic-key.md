# Anthropic API key

Console's Growth AI drafts call Claude through `@nexora/ai-relay` with
`GATEWAY_UPSTREAM_API_KEY` from `infrastructure/docker/.env.prod`. Without it the
draft action answers "Upstream provider not configured".

## Check that it is set and works (prints no secret)

On the host, from `/opt/nexora/infrastructure/docker`:

```bash
k=$(grep -E '^GATEWAY_UPSTREAM_API_KEY=' .env.prod | cut -d= -f2- | tr -d "\"'")
if [ -z "$k" ]; then echo "BRAK KLUCZA"; else
  curl -s -o /dev/null -w 'HTTP %{http_code}\n' https://api.anthropic.com/v1/models \
    -H "x-api-key: $k" -H "anthropic-version: 2023-06-01"
fi; unset k
```

- `HTTP 200`: the key works.
- `HTTP 401`: the key is revoked or wrong; make a new one.
- `BRAK KLUCZA`: it is not set.

Then check that Console sees it (prints only whether it is set):

```bash
sudo docker compose --env-file .env.prod -f docker-compose.prod.yml exec console \
  sh -c 'test -n "$GATEWAY_UPSTREAM_API_KEY" && echo set || echo missing'
```

## Make a new key

1. Anthropic Console → Settings → API keys → Create key (name it `nexora-prod`).
2. On the host, edit `.env.prod` (mode 600) and set `GATEWAY_UPSTREAM_API_KEY=<key>`.
   Do not paste it into a chat, a commit or a shell history you share.
3. `/opt/nexora/infrastructure/deployment/deploy.sh nexora console` and run the check above.
4. Revoke the old key in the Anthropic Console.
