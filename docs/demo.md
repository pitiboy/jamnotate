# Offline demo

`npm run demo` builds the bundle and serves the demo pages on <http://localhost:4173>. Everything runs
locally: the gateway is the real gateway core (`gateway/core/`) wired to an in-memory GitHub
(`test/support/mock-github.ts`) and a fixed demo user, so no network, account or token is needed.

```sh
npm ci
npm run demo                       # build + serve
PORT=5000 npm run demo:serve       # serve an existing build on another port
DEMO_SEED=0 npm run demo:serve     # start without the sample thread
```

All demo text is short made-up sample text. Never put real site text in the demo.

## Pages

| URL     | What it shows                                                                                       |
| ------- | --------------------------------------------------------------------------------------------------- |
| `/`     | A plain static page with one seeded thread.                                                         |
| `/spa/` | A small single-page app: `pushState` router, content rendered late, hostile CSS, `data-theme` hook. |
| `/hu`   | The same widget in Hungarian.                                                                       |

## Mock gateway

- The API is mounted at `/api/jamnotate/*` with the same routes, validation, origin checks and error codes as
  the real gateway; only identity (always "Demo User") and storage (in memory) are faked.
- Data is lost when the server stops.
- `POST /__reset?seed=1&autoclose=0` resets the store (used by the end-to-end tests). `seed=1` adds the sample
  thread; `autoclose=1` turns on `JAMNOTATE_AUTOCLOSE_ORPHANED`.

## End-to-end tests

Playwright starts the same server (`playwright.config.ts`) and runs `test/e2e/` against it:

```sh
npm run test:e2e                         # Chromium
E2E_ALL_BROWSERS=1 npm run test:e2e      # Chromium, Firefox and WebKit (as in CI)
```

## Screenshots

The documentation screenshots in `docs/images/` are taken from the demo:

```sh
npm run build && npm run screenshots
```

## Live mode (not set up yet)

An optional live e2e run against a throwaway **private** repository is planned (issue #28). It needs the
Actions variable `JAMNOTATE_E2E_REPO` and the Actions secret `JAMNOTATE_E2E_GITHUB_TOKEN` (fine-grained token,
Issues read/write on that repository only); see [configuration.md](configuration.md).
