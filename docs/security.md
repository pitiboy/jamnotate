# Security

> The full threat model (assets, trust boundaries, token handling, privacy) is added in issue #26. This page
> currently documents the security automation of the repository.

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
`test/unit/gateway-hardening.test.ts`.

| Rule          | Behaviour                                                                                                                                                                                |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Methods       | Only `GET` and `POST`; anything else (including `OPTIONS` preflight) is `405`.                                                                                                           |
| Origin (CSRF) | `POST` requires `Origin` equal to the API's origin or one of `JAMNOTATE_ALLOWED_ORIGINS`; `Sec-Fetch-Site: cross-site` is refused. A foreign or opaque `Origin` on `GET` is refused too. |
| CORS          | None. No `Access-Control-*` headers are ever sent.                                                                                                                                       |
| Content type  | `POST` bodies must be `application/json` (`415` otherwise), which cross-site HTML forms cannot send.                                                                                     |
| Body size     | 32 KB, checked from `Content-Length` and while streaming (`413`). Bodies must be valid UTF-8.                                                                                            |
| Validation    | Comment ≤ 5000 chars, `anchor.exact` ≤ 2000, prefix/suffix ≤ 64, page a path ≤ 512, ids positive integers. Control characters are stripped; unknown fields are dropped, never forwarded. |
| Rate limit    | Per user: `JAMNOTATE_RATE_LIMIT_PER_MINUTE` writes (default 10) and 12× that for reads, `429` with `Retry-After`. In-memory per instance.                                                |
| Authorisation | Only issues carrying the jamnotate label in `JAMNOTATE_REPO` are read or changed.                                                                                                        |
| Output        | JSON only, `Cache-Control: no-store`, `nosniff`, `default-src 'none'` CSP, generic messages with stable codes; upstream bodies and tokens are never returned.                            |
| Audit         | One log line per write: `{audit, user, action, thread}`; no comment text.                                                                                                                |
| Privacy       | Commenter e-mail addresses stay in the private repo and in audit logs; the API returns names only.                                                                                       |

### GitHub token scope

Use a **fine-grained personal access token** limited to the comments repository with **Issues: Read and
write** only (Metadata read is implicit). Do not use a classic token: its `repo` scope grants every private
repository of the account. Details in [gateway-cloudflare.md](gateway-cloudflare.md).
