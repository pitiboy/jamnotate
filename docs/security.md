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
