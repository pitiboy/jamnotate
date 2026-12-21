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

<!-- channels -->

## Alternatives

- **GitHub's own e-mails** already work: watch the comments repository (_Watch → All activity_ or _Custom →
  Issues_) and GitHub mails you every new issue and comment. No configuration in jamnotate is needed.
- A GitHub Actions workflow in the comments repository on `issues` / `issue_comment` events could forward
  notifications as well; the gateway-side channels above are simpler and keep the text out of Actions logs.
