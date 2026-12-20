# Cloudflare Pages example

Files to copy into the host site's Pages project:

- `functions/api/jamnotate/[[path]].ts`: the Pages Function that mounts the gateway.
- `jamnotate-gateway.mjs`: the bundled adapter from `dist/gateway/cloudflare.mjs` (built by `npm run build`).
- `wrangler.toml`: example non-secret variables. Secrets go in the dashboard or `wrangler pages secret put`.
- `.dev.vars.example`: template for local secrets with `wrangler pages dev`.

See [docs/gateway-cloudflare.md](../../docs/gateway-cloudflare.md) for the full setup, including the
Cloudflare Access application and the exact GitHub token scopes.
