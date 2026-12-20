# jamnotate

Text-anchored comment threads for static (JAMStack) sites. One thread is one GitHub issue in a private,
configurable comments repository. See issue #1 for the product requirements.

> Work in progress. Full documentation follows in `docs/`.

## Development

```sh
npm ci
npm run lint && npm run typecheck && npm test && npm run build
```

## Layout

| Path                  | Purpose                                                             |
| --------------------- | ------------------------------------------------------------------- |
| `src/`                | Browser bundle (`config`, `anchoring`, `api`, `ui`, `i18n`)         |
| `shared/`             | Types and the issue format shared by the bundle and the gateway     |
| `gateway/core/`       | Platform-independent gateway core (GitHub REST mapping, validation) |
| `gateway/cloudflare/` | Cloudflare Pages Function adapter with Cloudflare Access JWT checks |
| `notifiers/`          | Server-side notification adapters (Telegram, ntfy, email)           |
| `demo/`               | Offline demo pages with made-up text and a mock gateway             |
| `test/`               | Unit tests (`test/unit`, Vitest) and end-to-end tests (`test/e2e`)  |
| `scripts/`            | Build, bundle-size and secret-leak checks                           |
| `docs/`               | Documentation                                                       |
