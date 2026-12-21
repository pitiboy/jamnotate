# Notifications

The gateway can notify you when someone comments, replies or resolves a thread. Notifications run **after a
successful write**, in the background (`waitUntil` on Cloudflare); a failing or slow channel (5 s timeout) is
logged and never fails the user's request. Each channel is enabled only when its variables are set.

| Event             | When                                   |
| ----------------- | -------------------------------------- |
| `thread.created`  | a new comment thread was created       |
| `reply.created`   | a reply was added                      |
| `thread.resolved` | a thread was resolved (or auto-closed) |

## Content

Every notification contains a one-line title (author and page), a **short excerpt of the comment** (at most
140 characters), and a link: the page (`JAMNOTATE_SITE_URL` + path + `#jamnotate-<id>`) when
`JAMNOTATE_SITE_URL` is set, else the GitHub issue. The language follows `JAMNOTATE_LOCALE`.

The **commented page text is not included** by default, because notification services are third parties and
the page text can be confidential. Set `JAMNOTATE_NOTIFY_EXCERPT=true` to add a quote of at most 100
characters. Commenter e-mail addresses are never included.

## Channels

### Telegram

Variables: `JAMNOTATE_TELEGRAM_BOT_TOKEN` (secret) and `JAMNOTATE_TELEGRAM_CHAT_ID`. One Bot API
`sendMessage` call per event, HTML-escaped, link previews off.

1. In Telegram, talk to **@BotFather** → `/newbot`, choose a name; copy the token (`123456:ABC…`).
2. Add the bot to a private group (or start a direct chat with it) and send it any message.
3. Find the chat id: open `https://api.telegram.org/bot<token>/getUpdates` in a browser and read
   `result[].message.chat.id` (groups have negative ids, e.g. `-1001234567890`).
4. Set both variables in the gateway environment (the token as a **secret**).

**Manual verification:** create a comment on the site; the chat receives "New comment by … on /…" with the
excerpt and a link. If nothing arrives, the gateway log shows `notification failed` with `adapter: telegram`
and the HTTP status (401 = wrong token, 400/403 = wrong chat id or the bot is not in the chat).

### ntfy

Variables: `JAMNOTATE_NTFY_TOPIC` (enables it), `JAMNOTATE_NTFY_URL` (default `https://ntfy.sh`) and the
optional secret `JAMNOTATE_NTFY_TOKEN` for protected topics or self-hosted servers. One JSON publish per event
with title, message, priority (3, resolves 2), a tag and the click link.

1. Install the ntfy app (Android/iOS) or use the web app.
2. On the public `ntfy.sh` anyone who knows the topic can read it: pick a **long random topic name**
   (e.g. `site-comments-7f3a9c2e1b`), or better, use a self-hosted server or a reserved topic with an access
   token.
3. Subscribe to the topic in the app, then set the variables in the gateway environment.

**Manual verification:** `curl -d "test" https://ntfy.sh/<topic>` should reach your phone; then create a
comment on the site.

### E-mail

Variables: `JAMNOTATE_EMAIL_API_KEY` (secret), `JAMNOTATE_EMAIL_FROM`, `JAMNOTATE_EMAIL_TO` (comma-separated,
at most 20), `JAMNOTATE_EMAIL_PROVIDER` (`resend`, default, or `mailgun`) and optionally
`JAMNOTATE_EMAIL_API_URL`. One HTTP API call per event with a plain-text body; no SMTP.

- **Resend**: create an API key with _Sending access_ only, verify your sending domain, set
  `JAMNOTATE_EMAIL_FROM` to an address on it. Endpoint `https://api.resend.com/emails`.
- **Mailgun**: use a _sending key_ of your domain. The endpoint is derived from the sender's domain
  (`https://api.mailgun.net/v3/<domain>/messages`); for the EU region set
  `JAMNOTATE_EMAIL_API_URL=https://api.eu.mailgun.net/v3/<domain>/messages`.

Remember that **GitHub already e-mails watchers** of the comments repository about every new issue and comment
(see _Alternatives_); this channel is only needed for people without access to that repository or for a
shorter, localised message.

**Manual verification:** create a comment; the recipients get "[jamnotate] New comment by … on /…". If not,
the gateway log shows `notification failed` with `adapter: email` and the provider's HTTP status.

## Alternatives

- **GitHub's own e-mails** already work: watch the comments repository (_Watch → All activity_ or _Custom →
  Issues_) and GitHub mails you every new issue and comment. No configuration in jamnotate is needed.
- A GitHub Actions workflow in the comments repository on `issues` / `issue_comment` events could forward
  notifications as well; the gateway-side channels above are simpler and keep the text out of Actions logs.
