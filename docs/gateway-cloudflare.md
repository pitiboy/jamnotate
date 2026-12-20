# Gateway on Cloudflare Pages (behind Cloudflare Access)

The reference deployment runs the gateway as a **Pages Function on the same origin as the site**, with the
whole site (or at least `/api/jamnotate/*`) protected by **Cloudflare Access**. The browser talks to
`/api/jamnotate/*`; the function verifies the Access JWT and calls the GitHub REST API with a bot token that
only the function knows.

```
browser ──(same origin, Access cookie)──> Cloudflare Access ──(Cf-Access-Jwt-Assertion)──> Pages Function
                                                                                              │ bot token
                                                                                              ▼
                                                                                   GitHub REST API (private repo)
```

## 1. Comments repository and token

1. Create (or pick) a **private** repository for the comments, e.g. `acme/site-comments`.
2. Create a **fine-grained personal access token** (GitHub → Settings → Developer settings → Fine-grained
   tokens), ideally for a dedicated bot account that is a collaborator on that repo:
   - **Repository access**: _Only select repositories_ → the comments repository only.
   - **Repository permissions**: **Issues: Read and write**. Metadata: Read-only is added automatically.
     Nothing else (no Contents, no Pull requests, no Administration).
   - **Expiration**: set one (e.g. 90 days or 1 year) and put the renewal in your calendar.
3. Labels are created on demand by the gateway with the Issues permission.

## 2. Cloudflare Access application

1. Zero Trust dashboard → _Access_ → _Applications_ → _Add an application_ → _Self-hosted_.
2. Application domain: your site (e.g. `docs.example.org`), path empty (whole site) or `api/jamnotate`.
   Protecting the whole site is recommended: the page text is confidential too.
3. Add a policy (e.g. _Allow_ → _Emails_ / _Emails ending in_ / an identity-provider group such as Google).
4. After saving, copy the **Application Audience (AUD) tag** (application → _Overview_).
5. Your **team domain** is `https://<team>.cloudflareaccess.com` (Zero Trust → _Settings_ → _Custom pages_).

## 3. Pages Function

1. Run `npm run build` in this repo (or download a release) and copy `dist/gateway/cloudflare.mjs` into the
   site's Pages project as `jamnotate-gateway.mjs` (project root, next to `functions/`).
2. Copy [`examples/cloudflare-pages/functions/api/jamnotate/[[path]].ts`](../examples/cloudflare-pages/functions/api/jamnotate/%5B%5Bpath%5D%5D.ts)
   to `functions/api/jamnotate/[[path]].ts`.
3. Set the variables in the Pages project (_Settings_ → _Variables and Secrets_, for Production and Preview):

| Variable                       | Type       | Value                                 |
| ------------------------------ | ---------- | ------------------------------------- |
| `JAMNOTATE_REPO`               | Plaintext  | `acme/site-comments`                  |
| `JAMNOTATE_ACCESS_TEAM_DOMAIN` | Plaintext  | `https://<team>.cloudflareaccess.com` |
| `JAMNOTATE_ACCESS_AUD`         | Plaintext  | the AUD tag                           |
| `JAMNOTATE_GITHUB_TOKEN`       | **Secret** | the fine-grained token                |

Optional variables (label, origins, rate limit, notifications) are listed in
[configuration.md](configuration.md). 4. Add the bundle to the site: `<script src="/jamnotate.js" defer></script>` (see
[integration.md](integration.md)).

## What the adapter verifies

For every request to `/api/jamnotate/*`:

- the `Cf-Access-Jwt-Assertion` header is present and at most 8 KB,
- the signature is **RS256** and verifies against the team JWKS
  (`<team domain>/cdn-cgi/access/certs`, cached for 10 minutes, refreshed on unknown `kid`),
- `iss` equals the team domain, `aud` contains the AUD tag, `exp`/`nbf` are valid (60 s clock tolerance),
- the token has an `email` claim. The display name is the `name` claim, else the part of the e-mail before `@`.

Anything else is answered with `401 unauthorized`. Missing `JAMNOTATE_ACCESS_*` or GitHub settings make every
request fail with `500 not_configured`; the reason is only logged.

## Local development

The offline demo (`npm run demo`) runs the same gateway core with a mock GitHub API and needs no accounts.
To run the real function locally with Wrangler:

```sh
cp examples/cloudflare-pages/.dev.vars.example .dev.vars   # put a test token in it, never commit it
npx wrangler pages dev public --compatibility-date=2026-12-01
```

Locally there is no Access in front of the function, so requests are rejected with `401` unless you send a
real Access token (e.g. via `cloudflared access curl https://your-site/api/jamnotate/me`). This is
deliberate: the adapter has no "skip authentication" switch.
