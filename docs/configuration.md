# Configuration

jamnotate has one typed configuration schema: [`shared/config-schema.ts`](../shared/config-schema.ts). The
table below is generated from it (`npm run docs:config`); a unit test fails when it is out of date.

## Kinds of variables

Every variable is a **build variable** of this repository (set it in the build environment, e.g. as a GitHub
Actions variable or secret, or in the host's deployment settings).

- **public**: baked into the browser bundle by `npm run build`. Invalid values fail the build. They can be
  overridden at runtime (see below).
- **server**: read only by the gateway. Not secret, but not needed in the browser (e.g. the private repo
  name), so never baked into the bundle.
- **secret**: read only by the gateway (or CI). Set them as encrypted gateway environment variables or
  GitHub Actions secrets. The build reads only public variables, and a post-build check fails when the value
  of any server or secret variable from the build environment appears in `dist/`.

## Variables

<!-- config-table:start -->

| Variable                          | Kind   | Used in         | Runtime key         | Type                                                      | Default           | Example                                                 | Description                                                                                    |
| --------------------------------- | ------ | --------------- | ------------------- | --------------------------------------------------------- | ----------------- | ------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `JAMNOTATE_GATEWAY_URL`           | public | bundle          | `gatewayUrl`        | gateway-url                                               | `/api/jamnotate`  | `/api/jamnotate`                                        | Base URL of the gateway API. Same-origin path recommended.                                     |
| `JAMNOTATE_LOCALE`                | public | bundle, gateway | `locale`            | `hu` / `en`                                               | `hu`              | `en`                                                    | UI language (and the language of notifications).                                               |
| `JAMNOTATE_POSITION`              | public | bundle          | `position`          | `bottom-right` / `bottom-left` / `top-right` / `top-left` | `bottom-right`    | `bottom-left`                                           | Corner of the floating toggle button.                                                          |
| `JAMNOTATE_THEME`                 | public | bundle          | `theme`             | `auto` / `light` / `dark`                                 | `auto`            | `dark`                                                  | `auto` follows `prefers-color-scheme` and the host `data-theme` attribute.                     |
| `JAMNOTATE_AUTOCLOSE_ORPHANED`    | public | bundle, gateway | `autocloseOrphaned` | boolean                                                   | `false`           | `true`                                                  | Close threads whose text can no longer be found. The gateway enforces its own copy.            |
| `JAMNOTATE_REPO`                  | server | gateway         | –                   | repo                                                      | **required**      | `acme/site-comments`                                    | Private repository (`owner/name`) that stores the comment issues.                              |
| `JAMNOTATE_LABEL`                 | server | gateway         | –                   | label                                                     | `jamnotate`       | `jamnotate`                                             | Label on every thread issue; page labels are `<label>:page:<slug>`.                            |
| `JAMNOTATE_ACCESS_TEAM_DOMAIN`    | server | gateway         | –                   | url                                                       | **required**      | `https://acme.cloudflareaccess.com`                     | Cloudflare Access team domain (JWT issuer and JWKS host). Cloudflare adapter only.             |
| `JAMNOTATE_ACCESS_AUD`            | server | gateway         | –                   | string                                                    | **required**      | `4f6c...e21a`                                           | Application Audience (AUD) tag of the Access application. Cloudflare adapter only.             |
| `JAMNOTATE_ALLOWED_ORIGINS`       | server | gateway         | –                   | list                                                      | `(empty)`         | `https://preview.example.org`                           | Extra allowed `Origin`s (comma-separated). Empty = same origin only. No CORS headers are sent. |
| `JAMNOTATE_RATE_LIMIT_PER_MINUTE` | server | gateway         | –                   | integer                                                   | `10`              | `20`                                                    | Writes per user per minute (per gateway instance).                                             |
| `JAMNOTATE_SITE_URL`              | server | gateway         | –                   | url                                                       | –                 | `https://docs.example.org`                              | Public site URL, used to build page links in notifications.                                    |
| `JAMNOTATE_NOTIFY_EXCERPT`        | server | gateway         | –                   | boolean                                                   | `false`           | `true`                                                  | Include a short excerpt of the commented page text in notifications.                           |
| `JAMNOTATE_TELEGRAM_CHAT_ID`      | server | gateway         | –                   | string                                                    | –                 | `-1001234567890`                                        | Telegram chat id. Telegram is enabled when this and the bot token are set.                     |
| `JAMNOTATE_NTFY_URL`              | server | gateway         | –                   | url                                                       | `https://ntfy.sh` | `https://ntfy.example.org`                              | ntfy server URL.                                                                               |
| `JAMNOTATE_NTFY_TOPIC`            | server | gateway         | –                   | string                                                    | –                 | `site-comments-7f3a9c`                                  | ntfy topic. ntfy is enabled when this is set. Use a hard-to-guess name on ntfy.sh.             |
| `JAMNOTATE_EMAIL_PROVIDER`        | server | gateway         | –                   | `resend` / `mailgun`                                      | `resend`          | `mailgun`                                               | E-mail HTTP API flavour.                                                                       |
| `JAMNOTATE_EMAIL_API_URL`         | server | gateway         | –                   | url                                                       | –                 | `https://api.eu.mailgun.net/v3/mg.example.org/messages` | Override of the provider endpoint (e.g. Mailgun EU region).                                    |
| `JAMNOTATE_EMAIL_FROM`            | server | gateway         | –                   | string                                                    | –                 | `jamnotate <notify@example.org>`                        | Sender address. E-mail is enabled when this, the recipients and the API key are set.           |
| `JAMNOTATE_EMAIL_TO`              | server | gateway         | –                   | list                                                      | –                 | `editor@example.org,author@example.org`                 | Comma-separated recipients.                                                                    |
| `JAMNOTATE_GITHUB_TOKEN`          | secret | gateway         | –                   | string                                                    | **required**      | `github_pat_…`                                          | Fine-grained PAT: Issues read/write on `JAMNOTATE_REPO` only.                                  |
| `JAMNOTATE_TELEGRAM_BOT_TOKEN`    | secret | gateway         | –                   | string                                                    | –                 | `123456:ABC…`                                           | Telegram bot token from @BotFather.                                                            |
| `JAMNOTATE_NTFY_TOKEN`            | secret | gateway         | –                   | string                                                    | –                 | `tk_…`                                                  | Optional ntfy access token for protected topics.                                               |
| `JAMNOTATE_EMAIL_API_KEY`         | secret | gateway         | –                   | string                                                    | –                 | `re_…`                                                  | API key of the e-mail provider.                                                                |
| `JAMNOTATE_E2E_REPO`              | server | ci              | –                   | repo                                                      | –                 | `acme/jamnotate-e2e`                                    | Throwaway private repo for the optional live e2e job (Actions variable).                       |
| `JAMNOTATE_E2E_GITHUB_TOKEN`      | secret | ci              | –                   | string                                                    | –                 | `github_pat_…`                                          | Token for the live e2e job (Actions secret, Issues read/write on the e2e repo only).           |

<!-- config-table:end -->

## Runtime override

Public variables can be overridden per page, in this order of precedence (last wins):

1. values baked in at build time (or the defaults above),
2. `window.JAMNOTATE_CONFIG`, set before the script tag,
3. `data-*` attributes on the `<script>` tag.

```html
<script>
  window.JAMNOTATE_CONFIG = { locale: 'en', position: 'bottom-left' };
</script>
<script src="/jamnotate.js" data-gateway-url="/api/jamnotate" data-theme="dark" defer></script>
```

Runtime keys are the camelCase keys from the table (`gatewayUrl`, `locale`, `position`, `theme`,
`autocloseOrphaned`); as `data-*` attributes use kebab-case (`data-gateway-url`). One runtime-only key,
`page` (`data-page`), sets the page identifier; it defaults to the normalised `location.pathname`.
Another runtime-only key, `highlightMode` (`data-highlight-mode`): `auto` (default, CSS Custom Highlight API
where supported) or `mark` (always wrap highlighted text in `<mark>` elements).

Unknown keys and invalid values are ignored with a console warning, so a bad override never breaks the page.
Server and secret variables cannot be set at runtime.

## Gateway

The gateway reads its variables from its own environment at startup. Missing required variables
(`JAMNOTATE_REPO`, `JAMNOTATE_GITHUB_TOKEN`, and for the Cloudflare adapter `JAMNOTATE_ACCESS_TEAM_DOMAIN` and
`JAMNOTATE_ACCESS_AUD`) make every request fail with the generic `not_configured` error, and the reason is
logged server-side only.
