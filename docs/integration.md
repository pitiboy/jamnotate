# Integration guide

This guide wires jamnotate into an existing static site, step by step. It assumes the reference deployment:
the site is served by **Cloudflare Pages**, protected by **Cloudflare Access**, and the gateway runs as a
Pages Function on the same origin. Other hosts need their own thin adapter over `gateway/core/` (see
[FAQ](faq.md)).

```
your site (static HTML) + jamnotate.js ──> /api/jamnotate/* (Pages Function) ──> GitHub issues (private repo)
```

## Checklist

1. [Create the comments repository and the token](#1-comments-repository-and-token)
2. [Protect the site with Cloudflare Access](#2-cloudflare-access)
3. [Build jamnotate with your configuration](#3-build-the-bundle)
4. [Add the gateway function to the site](#4-add-the-gateway)
5. [Add the script tag](#5-add-the-script-tag)
6. [Optional: SPA hooks, theming, notifications](#6-single-page-apps)
7. [Verify](#9-verify)

## 1. Comments repository and token

Create a **private** repository for the comments (for example `acme/site-comments`) and a fine-grained token
with **Issues: Read and write** on that repository only. Exact steps:
[gateway-cloudflare.md § 1](gateway-cloudflare.md#1-comments-repository-and-token). The repository must stay
private: comments quote the page text.

## 2. Cloudflare Access

Create a self-hosted Access application for the site (whole site recommended) and note the **team domain**
and the **Application Audience (AUD) tag**: [gateway-cloudflare.md § 2](gateway-cloudflare.md#2-cloudflare-access-application).
Everyone the Access policy lets in can read and change every comment thread.

## 3. Build the bundle

Public settings are baked into the bundle at build time. Set them as environment variables and build:

```sh
git clone https://github.com/pitiboy/jamnotate && cd jamnotate
npm ci
JAMNOTATE_LOCALE=en JAMNOTATE_POSITION=bottom-right npm run build
```

This writes:

| File                          | Copy it to                                                               |
| ----------------------------- | ------------------------------------------------------------------------ |
| `dist/jamnotate.js`           | the site's static files, e.g. `/jamnotate.js`                            |
| `dist/gateway/cloudflare.mjs` | the Pages project root as `jamnotate-gateway.mjs` (next to `functions/`) |

All variables, their kinds and defaults are in [configuration.md](configuration.md). Only **public** variables
reach the bundle; the build fails if a server or secret value from the build environment leaks into `dist/`.
You can also leave the defaults and override per page at runtime (step 5).

## 4. Add the gateway

1. Copy [`examples/cloudflare-pages/functions/api/jamnotate/[[path]].ts`](../examples/cloudflare-pages/functions/api/jamnotate/%5B%5Bpath%5D%5D.ts)
   to `functions/api/jamnotate/[[path]].ts` in the site's Pages project.
2. Set the gateway variables in the Pages project (_Settings → Variables and Secrets_), for Production and
   Preview:

   | Variable                       | Kind   | Example                             |
   | ------------------------------ | ------ | ----------------------------------- |
   | `JAMNOTATE_REPO`               | text   | `acme/site-comments`                |
   | `JAMNOTATE_ACCESS_TEAM_DOMAIN` | text   | `https://acme.cloudflareaccess.com` |
   | `JAMNOTATE_ACCESS_AUD`         | text   | the AUD tag from step 2             |
   | `JAMNOTATE_GITHUB_TOKEN`       | secret | the fine-grained token from step 1  |

3. Deploy. Opening `/api/jamnotate/me` in a signed-in browser should return your name as JSON.

Details, local development with `wrangler pages dev`, and what the adapter verifies:
[gateway-cloudflare.md](gateway-cloudflare.md).

## 5. Add the script tag

Add one script tag to every page that should be commentable, ideally in the shared layout template:

```html
<script src="/jamnotate.js" defer></script>
```

With comment mode off, jamnotate only adds a small toggle button in a shadow root; the page itself is not
changed. Runtime overrides (public keys only), last wins:

```html
<script>
  window.JAMNOTATE_CONFIG = { locale: 'en', position: 'bottom-left' };
</script>
<script src="/jamnotate.js" data-theme="dark" defer></script>
```

| Attribute / key                                 | Meaning                                                               |
| ----------------------------------------------- | --------------------------------------------------------------------- |
| `data-gateway-url` / `gatewayUrl`               | API base URL, default `/api/jamnotate`                                |
| `data-locale` / `locale`                        | `hu` (default) or `en`                                                |
| `data-position` / `position`                    | corner of the toggle button                                           |
| `data-theme` / `theme`                          | `auto`, `light` or `dark`                                             |
| `data-autoclose-orphaned` / `autocloseOrphaned` | close threads whose text disappeared                                  |
| `data-page` / `page`                            | page id (a path); default is the normalised `location.pathname`       |
| `data-highlight-mode` / `highlightMode`         | `auto` (CSS Custom Highlight API) or `mark` (always wrap in `<mark>`) |
| `data-autoinit="false"`                         | do not start automatically; call `window.JamNotate.init()` yourself   |

Threads are grouped by page id. Two URLs that show the same content (for example with and without a trailing
`/index.html`) are normalised to one id; set `data-page` when your URLs differ in other ways.

## 6. Single-page apps

jamnotate notices client-side navigation on its own: it listens to `popstate` and wraps
`history.pushState` / `replaceState`. On every navigation it reloads the threads for the new page id and
re-anchors them. Content that renders after navigation is picked up as it appears.

If your router changes the page in another way, tell jamnotate explicitly:

```js
// either call the API (optional page id, default from the URL)
window.JamNotate.navigate('/guide/setup');
// or dispatch the event
window.dispatchEvent(new CustomEvent('jamnotate:navigate', { detail: { page: '/guide/setup' } }));
```

`window.JamNotate` also has `version`, `config` (the effective configuration), `init()` and `destroy()`
(removes the UI and restores the page).

## 7. Theming

The UI follows `prefers-color-scheme` and a `data-theme="dark"` / `"light"` attribute on `<html>` or
`<body>` when `theme` is `auto`. Colours are CSS custom properties that you can set on `:root` of the host
page (they inherit into the shadow root):

| Property                       | Used for                             |
| ------------------------------ | ------------------------------------ |
| `--jamnotate-accent`           | buttons, pins, focus ring            |
| `--jamnotate-accent-fg`        | text on the accent colour            |
| `--jamnotate-bg`               | card and panel background            |
| `--jamnotate-fg`               | text                                 |
| `--jamnotate-muted`            | secondary text                       |
| `--jamnotate-border`           | borders                              |
| `--jamnotate-danger`           | error messages                       |
| `--jamnotate-highlight`        | highlighted (commented) text         |
| `--jamnotate-highlight-active` | highlight of the thread that is open |

```css
:root {
  --jamnotate-accent: #0f766e;
  --jamnotate-highlight: rgba(45, 212, 191, 0.35);
}
```

Keep the accent contrast at least 4.5:1 against `--jamnotate-accent-fg`.

## 8. Notifications (optional)

Telegram, ntfy and e-mail notifications for new threads, replies, resolves and reopens are configured with
gateway variables only: [notifications.md](notifications.md).

## 9. Verify

1. Open a page while signed in through Access. The toggle button appears in the chosen corner.
2. Turn comment mode on, select a sentence, write a comment and send it.
3. A new issue appears in the comments repository with the quote and a hidden metadata block
   ([issue-format.md](issue-format.md)).
4. Reload the page: the highlight and the pin come back at the same text.
5. Open `/api/jamnotate/me` in a private window without signing in: Access must block it.

If something fails, the browser console shows `[jamnotate]` warnings, the API answers with stable error codes
(`unauthorized`, `forbidden`, `not_configured`, `rate_limited`, …), and the gateway's Cloudflare logs show the
reason without secrets. See also the [FAQ](faq.md).
