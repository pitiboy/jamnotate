# Security

This page is the threat model of jamnotate and the security rules every change must keep. Report
vulnerabilities privately (see [SECURITY.md](../SECURITY.md)).

## Assets

| Asset                      | Why it matters                                                                    |
| -------------------------- | --------------------------------------------------------------------------------- |
| GitHub bot token           | Read/write on the comment issues of the comments repository.                      |
| Comment content            | Comments **quote the page text**, which can be confidential (unpublished drafts). |
| Identity of commenters     | Names and e-mail addresses of signed-in users.                                    |
| Notification credentials   | Telegram bot token, ntfy token, e-mail API key.                                   |
| Integrity of the host page | The bundle runs on the host site; it must not open XSS or break the page.         |

## Trust boundaries

```
 [browser: host page + jamnotate bundle]      untrusted input: selections, comment text, URL
        │  same-origin HTTPS, Access session cookie (no token in JS)
 [Cloudflare Access]                           authenticates the user (e.g. Google), issues a signed JWT
        │  Cf-Access-Jwt-Assertion
 [gateway (Pages Function)]                    verifies JWT, validates input, holds the secrets
        │  bot token (fine-grained PAT)          │ notification credentials
 [GitHub REST API: private comments repo]     [Telegram / ntfy / e-mail provider: third parties]
```

- The **browser is untrusted**: everything it sends is validated and size-limited; it never sees a token.
- **Access** is trusted to authenticate; the gateway still verifies every JWT itself (no trust in headers
  alone): RS256 against the team JWKS, `aud`, `iss`, `exp`/`nbf`, a required `iat`, 60 s clock tolerance and a
  required `email` claim, so service tokens are refused.
- **All signed-in users are equally trusted.** There is no per-user authorisation: anyone who passes the Access
  policy can create, reply to, resolve, reopen and re-anchor any thread. The Access policy is the only access
  control, so keep it to the people who should see and change every comment.
- **GitHub** is trusted storage. Issues can be edited by repository collaborators, so issue content is
  treated as untrusted when parsed and rendered.
- **Notification providers** are third parties: they receive as little as possible (see Privacy).

## Token handling

- The GitHub token is a **fine-grained PAT** limited to the comments repository with **Issues: read and write**
  only, ideally of a dedicated bot account, with an expiry date.
- Secrets live only in the gateway environment (encrypted Pages variables) or GitHub Actions secrets. The
  build reads only public variables, and a post-build check plus a unit test fail when any server or secret
  value appears in `dist/`.
- The token is only ever sent in the `Authorization` header to `api.github.com`; pagination links outside the
  repository and redirects are not followed; tokens are never logged or returned.
- Notification secrets are never logged either. The Telegram bot token is part of the API URL path, so it is
  format-checked before use and that URL is never logged.

## XSS and markdown

- All UI lives in a shadow root and is built with DOM APIs and `textContent`. ESLint forbids `innerHTML`,
  `outerHTML` and `insertAdjacentHTML` in `src/`.
- Comments are rendered with a small markdown subset built from DOM nodes: bold, italic, code, line breaks and
  `http(s)` links with `rel="noopener noreferrer nofollow"`. HTML in a comment is shown as text; other URL
  schemes (`javascript:`, `data:`) are not linked.
- In the issue body, user text cannot fake the hidden metadata (the last block wins, HTML comment openers are
  defused) and `@mentions` are neutralised so comments never ping GitHub users.
- The gateway only answers JSON with `nosniff`, `default-src 'none'` and generic error messages, so nothing it
  returns can be rendered as HTML.

## CSRF and origin

No CORS headers; writes require an allowed `Origin` and `Content-Type: application/json`. When the browser
sends `Sec-Fetch-Site`, only `same-origin` and `same-site` are accepted, unless the `Origin` is listed in
`JAMNOTATE_ALLOWED_ORIGINS`. Check the `SameSite` setting of the Access session cookie in your Access
application as an extra layer. Details in the hardening table.

## Rate limiting

Per-user fixed-window limits in memory per gateway instance: `JAMNOTATE_RATE_LIMIT_PER_MINUTE` writes per
minute (default 10; at least 1, `0` is refused at startup) and `max(60, 12 × writes)` reads per minute; GitHub's own rate limits are
mapped to `429` with `Retry-After`. Cloudflare isolates do not share memory, so this is a per-instance limit;
for strict global limits plug a KV/Durable Object limiter into the `RateLimiter` interface. Only signed-in
users can reach the API at all.

## Privacy

- **The comments repository must be private.** Comments quote page text; a public repo would publish it.
- **This code repository is public and contains no site text**: tests, fixtures, demo and docs use short
  made-up text only.
- The browser receives commenter **names only**; e-mail addresses stay in the private repo's hidden metadata
  (readable by its collaborators) and in gateway audit logs.
- Notifications contain the author name, page path, a link and a short comment excerpt (≤ 140 chars). The
  commented page text is only added (≤ 100 chars) with `JAMNOTATE_NOTIFY_EXCERPT=true`.
- Notification links point to the issue, so they reveal the owner and name of the private comments
  repository to everyone in the notification channel.
- Audit log lines contain the user's e-mail, the action and the issue number, never comment text.

## Data retention

Comments live as GitHub issues until someone deletes them; resolving only closes them. To delete a user's
data, delete or edit the issues and comments in the comments repository (search the hidden metadata for the
e-mail address). Gateway logs follow the Cloudflare plan's log retention; besides audit lines they contain, for refused
requests, the `Origin` value and the request path, which are attacker-supplied. Notification channels keep their
own copies (Telegram chat, ntfy cache of about 12 hours on ntfy.sh, mailboxes).

## Incident response

1. **Token leaked or suspected:** revoke the fine-grained PAT on GitHub immediately, create a new one with
   the same scope, update `JAMNOTATE_GITHUB_TOKEN` in the Pages project and redeploy. Check the comments
   repository's issues and the bot account's security log for unexpected activity.
2. **Notification credential leaked:** revoke the Telegram bot token (@BotFather → `/revoke`), the ntfy
   token, or the e-mail API key; set the new value; redeploy.
3. **Abuse by a signed-in user:** remember that every signed-in user can change every thread. Remove them
   from the Access policy; their existing Access session ends at
   expiry (or revoke it in Zero Trust → Users). Clean up issues if needed.
4. **Vulnerability in jamnotate:** follow SECURITY.md; release a patch and tell integrators to update the
   bundle and the gateway file.

## Review checklist for PRs touching the gateway, notifiers or the API client

The `gateway-reviewer` agent (`.claude/agents/gateway-reviewer.md`) runs this list; humans use it too:

- [ ] No secret is logged, returned, put in a URL that is logged, or reachable from the bundle.
- [ ] Every route requires a verified identity; Access JWT checks unchanged (RS256, `aud`, `iss`, expiry).
- [ ] Only issues with the jamnotate label in `JAMNOTATE_REPO` are touched; ids are validated integers.
- [ ] Every input is size-limited before parsing and validated with explicit limits; unknown fields dropped.
- [ ] Writes need an allowed Origin and JSON content type; no CORS headers added.
- [ ] Responses are JSON with the security headers and generic error codes; no upstream bodies.
- [ ] Per-user rate limits still apply to new routes.
- [ ] No e-mail addresses to the browser; notifications respect `JAMNOTATE_NOTIFY_EXCERPT`.
- [ ] Notification failures cannot fail the request; invalid notification config cannot break the gateway.
- [ ] Negative tests exist for each rule touched.

## Repository automation

| Control                           | Where                                      | What it does                                                                                 |
| --------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Dependabot                        | `.github/dependabot.yml`                   | Weekly update PRs for npm packages and GitHub Actions (grouped).                             |
| Dependency review                 | `.github/workflows/security.yml`           | On every PR, fails when a new dependency has a known vulnerability of moderate or higher.    |
| CodeQL                            | `.github/workflows/security.yml`           | `security-extended` analysis of JavaScript/TypeScript on push, PR and weekly.                |
| `npm audit --omit=dev`            | `.github/workflows/security.yml`           | Fails on moderate or higher advisories in production dependencies.                           |
| actionlint                        | `.github/workflows/security.yml`           | Lints every workflow; the binary is checksum-verified before use.                            |
| Pinned actions                    | all workflows                              | Every action is pinned to a full commit SHA, with the version in a comment.                  |
| Least-privilege permissions       | all workflows                              | Workflow default `permissions: {}`; each job requests only what it needs.                    |
| Secret-leak check                 | `scripts/check-bundle.ts`, unit tests      | The build fails when a server or secret value from the build environment appears in `dist/`. |
| Secret scanning + push protection | repository settings (owner)                | GitHub blocks pushes containing known token formats. See below.                              |
| Private vulnerability reporting   | repository settings (owner), `SECURITY.md` | Researchers report privately through the Security tab.                                       |

## Settings the owner enables once

These are repository settings and cannot be set from a workflow file:

1. **Settings → Advanced Security** (or _Code security_): enable _Dependency graph_, _Dependabot alerts_,
   _Dependabot security updates_, _Secret scanning_, _Push protection_ and _Private vulnerability reporting_.
2. **Settings → Advanced Security → Code scanning**: keep CodeQL on the _advanced_ setup (the workflow above);
   do not enable the default setup as well, or the two collide.
3. **Settings → Actions → General**: _Workflow permissions_ = _Read repository contents_; untick _Allow GitHub
   Actions to create and approve pull requests_.

## Gateway hardening

Implemented in [`gateway/core/hardening.ts`](../gateway/core/hardening.ts) and
[`gateway/core/validation.ts`](../gateway/core/validation.ts); every rule has a negative test in
`test/unit/gateway-hardening.test.ts` or, for authorisation, e-mail privacy, pagination and redirects, in
`test/unit/gateway-core.test.ts`.

| Rule          | Behaviour                                                                                                                                                                                                                                          |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Methods       | Only `GET` and `POST`; anything else (including `OPTIONS` preflight) is `405`.                                                                                                                                                                     |
| Origin (CSRF) | `POST` requires `Origin` equal to the API's origin or one of `JAMNOTATE_ALLOWED_ORIGINS`; a `Sec-Fetch-Site` other than `same-origin`/`same-site` is refused unless the `Origin` is allowed. A foreign or opaque `Origin` on `GET` is refused too. |
| CORS          | None. No `Access-Control-*` headers are ever sent.                                                                                                                                                                                                 |
| Content type  | `POST` bodies must be `application/json` (`415` otherwise), which cross-site HTML forms cannot send.                                                                                                                                               |
| Body size     | 32 KB, checked from `Content-Length` and while streaming (`413`). Bodies must be valid UTF-8.                                                                                                                                                      |
| Validation    | Comment ≤ 5000 chars, `anchor.exact` ≤ 2000, prefix/suffix ≤ 64, page a path ≤ 512, ids positive integers. Control characters are stripped; unknown fields are dropped, never forwarded.                                                           |
| Rate limit    | Per user: `JAMNOTATE_RATE_LIMIT_PER_MINUTE` writes (default 10, minimum 1) and `max(60, 12 × writes)` reads, `429` with `Retry-After`. In-memory per instance.                                                                                     |
| Authorisation | Only issues carrying the jamnotate label in `JAMNOTATE_REPO` are read or changed.                                                                                                                                                                  |
| Output        | JSON only, `Cache-Control: no-store`, `nosniff`, `default-src 'none'` CSP, generic messages with stable codes; upstream bodies and tokens are never returned.                                                                                      |
| Audit         | One log line per write: `{audit, user, action, thread}`; no comment text.                                                                                                                                                                          |
| Privacy       | Commenter e-mail addresses stay in the private repo and in audit logs; the API returns names only.                                                                                                                                                 |

### GitHub token scope

Use a **fine-grained personal access token** limited to the comments repository with **Issues: Read and
write** only (Metadata read is implicit). Do not use a classic token: its `repo` scope grants every private
repository of the account. Details in [gateway-cloudflare.md](gateway-cloudflare.md).
