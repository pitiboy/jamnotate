# AGENTS.md

Instructions for coding agents (and humans) working in this repository. `CLAUDE.md` points here.

## What this is

**jamnotate** is a framework-independent JS widget that adds text-anchored comment threads to static
(JAMStack) sites. One thread = one GitHub issue in a **private**, configurable comments repository
(`JAMNOTATE_REPO`). This repository only holds code. The product requirements are in issue #1 (PRD).

## Architecture decisions (from the PRD, do not change without a `decision` issue)

- The browser **never** holds a GitHub token. A thin **gateway** (reference: Cloudflare Pages Function on the
  same origin, behind Cloudflare Access) verifies identity and calls the GitHub REST API with a bot token.
- No separate backend and no database. The gateway is a thin adapter (`gateway/cloudflare/`) over a
  platform-independent core (`gateway/core/`).
- Anchoring: W3C Text Quote Selector style (`exact`, `prefix`, `suffix`) stored in a hidden JSON block in the
  issue body. Re-anchored on load: exact, then context, then fuzzy, else orphaned.
- Every environment variable is a **build variable** of this repo (see `docs/configuration.md`). Public ones are
  baked into the bundle; secrets only live in the gateway deployment. Runtime override through
  `window.JAMNOTATE_CONFIG` or `data-*` attributes on the script tag (public keys only).
- All UI lives in a shadow root. With comment mode off the host page is untouched.
- UI strings come from the message catalogue (`src/i18n`); locales `hu` (default) and `en`.
- Out of scope: anonymous commenting, AI integration, web push (backlog issues #29 to #31).

## Layout

`src/` browser bundle · `shared/` types and the issue format · `gateway/core/` gateway core ·
`gateway/cloudflare/` Cloudflare adapter · `notifiers/` notification adapters · `demo/` offline demo and mock
gateway · `test/unit` Vitest · `test/e2e` Playwright · `scripts/` build and checks · `docs/` documentation.

## Language rules

- Everything in the repository is **English**: code, comments, docs, commit messages, issues, PRs.
- UI strings are never hard-coded: add a key to every locale in `src/i18n`.

## Never do this

- Never put a GitHub token or any other secret in browser code, in the repo, in tests or in logs. Secrets are
  GitHub Actions secrets or gateway environment variables only. Tests use obviously fake values.
- Never put **real site text** anywhere (tests, fixtures, demo, screenshots, issues). Use short made-up text.
- Never render untrusted text with `innerHTML`; build DOM nodes and use `textContent`.
- Never echo tokens or upstream error bodies in gateway responses; return the stable generic error codes.
- Never commit a red state.

## How to run the checks

```sh
npm ci
npm run lint && npm run typecheck && npm test && npm run build   # the /check command
npm run test:e2e                                                  # when UI or the demo changed
```

`npm run build` also enforces the bundle budget (< 40 kB gzipped) and the secret-leak check.

## Commit style

- Small, single-purpose commits; one issue or one coherent module per commit, never mixed.
- English, imperative subject (`Add anchoring module`), body explains why, references the issue (`Refs #11`)
  and uses `Closes #11` on the commit that finishes it.
- After finishing an issue, add a short comment to it: what was done and how it was verified.

## Definition of done

1. Acceptance criteria of the issue restated and met.
2. Tests added (unit; e2e for UI behaviour). Lint, typecheck, unit tests and build pass.
3. Docs updated (`docs/`), both locales updated for new strings.
4. Gateway or API changes reviewed with the `gateway-reviewer` agent.
5. No secrets, no real site text.

## Decisions

Decisions belong to the owner. For an open question, open a `decision` issue (template provided): list the
options with trade-offs, recommend one, and wait for the owner. Do not implement a contested option meanwhile.

## Agents and commands

- `.claude/agents/gateway-reviewer.md`: security review of gateway/API changes.
- `.claude/agents/ui-tester.md`: Playwright checks of UI behaviour.
- `.claude/agents/build-checker.md`: bundle size and secret-leak checks.
- `.claude/commands/check.md` (`/check`) and `.claude/commands/work-issue.md` (`/work-issue N`).
