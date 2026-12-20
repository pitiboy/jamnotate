# Issue format

One jamnotate thread is one GitHub issue in the comments repository (`JAMNOTATE_REPO`). The format is
implemented in [`shared/issue-format.ts`](../shared/issue-format.ts) and shared by the gateway and the bundle.

## Title

`“<excerpt of the selected text, ≤ 60 chars>” – <page path>`, at most 200 characters.

## Body

```markdown
Should this say eight?

<!-- jamnotate:footer -->

---

> the ferry leaves at seven

— Ada Example · `/guide/intro` · via jamnotate

<!-- jamnotate:v1 {"schema":1,"page":"/guide/intro","anchor":{"exact":"the ferry leaves at seven","prefix":"Every morning ","suffix":". The captain","headingId":"harbour"},"author":{"name":"Ada Example","email":"ada@example.test"}} -->
```

- **Visible comment**: everything before `<!-- jamnotate:footer -->`. It can be edited on GitHub; jamnotate
  shows the edited text.
- **Footer**: a shortened quote of the selected text and the author, for people reading the issue on GitHub.
- **Hidden block** `<!-- jamnotate:v<schema> {json} -->`: the machine-readable metadata. The JSON is escaped
  so that it never contains `<`, `>` or `--`. When several blocks exist, the **last** valid one wins (a block
  typed into the comment text cannot override the real one).

| Field                                | Meaning                                                         |
| ------------------------------------ | --------------------------------------------------------------- |
| `schema`                             | Format version (currently `1`).                                 |
| `page`                               | Page identifier (normalised path).                              |
| `anchor.exact`, `.prefix`, `.suffix` | Text Quote Selector, whitespace-normalised; context ≈ 32 chars. |
| `anchor.headingId`                   | Optional id of the nearest preceding heading.                   |
| `variant`                            | Optional layer/variant name of the page.                        |
| `author.name`, `author.email`        | The signed-in commenter (the GitHub author is the bot).         |

`@mentions` in the visible text are neutralised with a zero-width space after `@`, so comments never ping
GitHub users; the parser removes it again.

## Labels

- `jamnotate` (configurable with `JAMNOTATE_LABEL`) on every thread.
- `jamnotate:page:<slug>` per page, created on demand. The slug is the lower-cased path with non-alphanumerics
  turned into `-` (`/` becomes `root`). Labels are at most 50 characters; longer slugs are cut and suffixed
  with an 8-character hash of the path. The gateway lists a page's threads with one label-filtered call and
  then also checks the `page` field, so a hash collision cannot mix pages.

## Replies

Replies are issue comments in the same shape:

```markdown
Agreed.

<!-- jamnotate:footer -->

— Bo Sample · via jamnotate

<!-- jamnotate:reply:v1 {"schema":1,"author":{"name":"Bo Sample","email":"bo@example.test"}} -->
```

Comments written directly on GitHub have no block; they are shown with the GitHub login as author.

## Resolve and reopen

- Resolve = close the issue with `state_reason: completed`.
- Orphan auto-close (`JAMNOTATE_AUTOCLOSE_ORPHANED=true`) = close with `state_reason: not_planned` and an
  explanatory comment.
- Reopen = set `state: open`.

## Tolerance

The parser never throws. Issues without a readable block (made by hand, or with a broken block) are listed
with `anchor: null` and appear in the _orphaned_ list, so nothing is lost. Unknown future schema versions are
read best-effort (known fields only).
