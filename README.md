# jamnotate

Text-anchored comment threads for static (JAMStack) sites. Readers select a sentence, write a comment, and
discuss it in a thread next to the text. Each thread is one **GitHub issue in a private comments
repository**, so there is no database and no separate backend: a thin gateway function on the same origin
does the GitHub calls.

![A comment thread anchored to a sentence of a made-up page](docs/images/thread.png)

## Why

- **Review drafts where they live.** Editors comment on the rendered page instead of in a separate document.
- **No backend to run.** Storage is GitHub issues; the gateway is one serverless function.
- **No tokens in the browser.** Users sign in through Cloudflare Access; only the gateway holds the GitHub token.
- **Framework independent.** One script tag; works with static pages and single-page apps; the UI lives in a
  shadow root and leaves the page untouched while comment mode is off.
- **Comments survive edits.** Threads are anchored by the quoted text and its context (W3C Text Quote
  Selector style) and re-anchored on load, with fuzzy matching; threads whose text is gone are listed as
  orphaned.

## How it works

```
 Browser (your static page + jamnotate.js, UI in a shadow root)
   │  same-origin fetch to /api/jamnotate/*, Access session cookie, no token
   ▼
 Cloudflare Access ── signs the user in (e.g. Google) and adds a signed JWT
   │
   ▼
 Gateway (Pages Function) ── verifies the JWT, validates and size-limits input, rate-limits
   │  bot token (fine-grained PAT, Issues read/write on one repo)      │ optional
   ▼                                                                   ▼
 GitHub issues in a PRIVATE comments repository           Telegram / ntfy / e-mail notifications
```

| ![Writing a comment](docs/images/composer.png) | ![All threads of the page](docs/images/panel.png) |
| ---------------------------------------------- | ------------------------------------------------- |
| Select text, write a comment.                  | The panel lists the page's threads.               |

## Try it offline

```sh
npm ci
npm run demo        # builds and serves http://localhost:4173 with a mock gateway
```

No accounts, network or tokens are needed: the demo pages use made-up text and an in-memory GitHub. See
[docs/demo.md](docs/demo.md).

## Add it to your site

Follow [docs/integration.md](docs/integration.md). In short:

1. Create a **private** comments repository and a fine-grained token with **Issues: Read and write** on it.
2. Protect the site with **Cloudflare Access**.
3. `npm run build` with your public settings; copy `dist/jamnotate.js` to the site and
   `dist/gateway/cloudflare.mjs` plus the example Pages Function to the Pages project.
4. Set the gateway variables (`JAMNOTATE_REPO`, `JAMNOTATE_GITHUB_TOKEN`, `JAMNOTATE_ACCESS_TEAM_DOMAIN`,
   `JAMNOTATE_ACCESS_AUD`) and deploy.
5. Add `<script src="/jamnotate.js" defer></script>` to your pages.

## Documentation

| Document                                            | Contents                                           |
| --------------------------------------------------- | -------------------------------------------------- |
| [integration.md](docs/integration.md)               | Step-by-step setup, script tag, SPA hooks, theming |
| [configuration.md](docs/configuration.md)           | Every variable: kind, default, runtime override    |
| [gateway-cloudflare.md](docs/gateway-cloudflare.md) | Cloudflare Pages + Access deployment, token scopes |
| [notifications.md](docs/notifications.md)           | Telegram, ntfy and e-mail notifications            |
| [issue-format.md](docs/issue-format.md)             | How a thread is stored in a GitHub issue           |
| [security.md](docs/security.md)                     | Threat model, hardening, incident response         |
| [demo.md](docs/demo.md)                             | Offline demo, mock gateway, screenshots            |
| [faq.md](docs/faq.md)                               | Frequently asked questions                         |

## Development

```sh
npm ci
npm run lint && npm run typecheck && npm test && npm run build   # the pre-commit gate
npm run test:e2e                                                  # Playwright against the offline demo
```

`npm run build` enforces the bundle budget (< 40 kB gzipped) and a secret-leak check. Contributor rules are
in [AGENTS.md](AGENTS.md); report vulnerabilities privately as described in [SECURITY.md](SECURITY.md).

| Path                  | Purpose                                                             |
| --------------------- | ------------------------------------------------------------------- |
| `src/`                | Browser bundle (`config`, `anchoring`, `api`, `ui`, `i18n`)         |
| `shared/`             | Types, configuration schema and the issue format                    |
| `gateway/core/`       | Platform-independent gateway core (GitHub REST mapping, validation) |
| `gateway/cloudflare/` | Cloudflare Pages Function adapter with Cloudflare Access JWT checks |
| `notifiers/`          | Server-side notification adapters (Telegram, ntfy, e-mail)          |
| `examples/`           | Files to copy into a Cloudflare Pages project                       |
| `demo/`               | Offline demo pages with made-up text and a mock gateway             |
| `test/`               | Unit tests (`test/unit`, Vitest) and end-to-end tests (`test/e2e`)  |
| `scripts/`            | Build, bundle checks, config docs and screenshots                   |
| `docs/`               | Documentation                                                       |

## License

[MIT](LICENSE)
