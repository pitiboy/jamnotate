# FAQ

### Do readers need a GitHub account?

No. They sign in through Cloudflare Access (for example with Google). The gateway writes the issues with one
bot token, and stores the commenter's name (and e-mail, in hidden metadata) in the issue.

### Can anonymous visitors comment?

No. Anonymous commenting is out of scope; every request needs a verified identity.

### Who can see and change comments?

Everyone who passes the Access policy can read every thread and reply, resolve, reopen or re-anchor any of
them. There are no per-user roles. Repository collaborators of the comments repository can also see and edit
the issues on GitHub.

### Why must the comments repository be private?

Comments quote the commented page text, which may be unpublished. A public repository would publish it.

### What happens when the page text changes?

On load, each thread is re-anchored: exact match first, then the stored context, then a fuzzy match. If the
text cannot be found, the thread is listed as **orphaned** in the panel, where it can be attached to new text
or (with `JAMNOTATE_AUTOCLOSE_ORPHANED=true`) is closed automatically.

### Does it work with single-page apps?

Yes. History navigation is detected automatically; for other routers call `window.JamNotate.navigate()` or
dispatch `jamnotate:navigate`. See [integration.md](integration.md#6-single-page-apps).

### Does it change my page or its styles?

With comment mode off it only adds a small toggle button inside a shadow root. With comment mode on it
highlights commented text with the CSS Custom Highlight API, or with removable `<mark>` elements in browsers
without it. `JamNotate.destroy()` removes everything.

### Can I host the gateway somewhere other than Cloudflare?

The gateway core in `gateway/core/` is platform independent (standard `Request`/`Response` and `fetch`). Only
Cloudflare Pages with Cloudflare Access has a ready adapter; another platform needs a small adapter that
verifies its own identity provider and passes the user to the core, like `gateway/cloudflare/`.

### How big is the bundle?

About 17 kB gzipped; the build fails above 40 kB.

### Which languages are supported?

Hungarian (`hu`, default) and English (`en`), set with `JAMNOTATE_LOCALE` or `data-locale`.

### Where do I get notified about new comments?

Optionally in Telegram, ntfy or by e-mail, configured on the gateway: [notifications.md](notifications.md).

### How do I delete someone's comments?

Delete or edit the issues and comments in the comments repository; see
[security.md](security.md#data-retention).
