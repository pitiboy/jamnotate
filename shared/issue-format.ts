/**
 * How a jamnotate thread maps to a GitHub issue (see docs/issue-format.md).
 *
 * Issue body:
 *
 *   <comment text>
 *
 *   <!-- jamnotate:footer -->
 *   ---
 *   > <quoted page text, shortened>
 *
 *   — <author> · `<page>` · via jamnotate
 *   <!-- jamnotate:v1 {"schema":1,"page":…,"anchor":…,"author":…} -->
 *
 * Replies are issue comments with the same shape (`jamnotate:reply:v1` block). Parsers tolerate hand-edited
 * issues, missing blocks and unknown schema versions.
 */
import type { Author, TextAnchor } from './types';

export const SCHEMA_VERSION = 1;
export const FOOTER_MARKER = '<!-- jamnotate:footer -->';
export const MAX_LABEL_LENGTH = 50;

export interface ThreadMeta {
  schema: number;
  page: string;
  anchor: TextAnchor;
  variant?: string;
  author: Author;
}

export interface ReplyMeta {
  schema: number;
  author: Author;
}

const BLOCK_RE = /<!--\s*jamnotate:v(\d+)\s+([\s\S]*?)\s*-->/g;
const REPLY_BLOCK_RE = /<!--\s*jamnotate:reply:v(\d+)\s+([\s\S]*?)\s*-->/g;

/** JSON that is safe inside an HTML comment: no `<`, `>` or `--` sequences. */
export function encodeHiddenJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/-(?=-)/g, '\\u002d');
}

/** Stop `@user` in user-provided text from pinging GitHub users (zero-width space after `@`). */
export function neutralizeMentions(text: string): string {
  return text.replace(/@(?=[A-Za-z0-9])/g, '@\u200b');
}

/**
 * Defuse HTML comment openers in user text, so a comment can neither hide the footer on GitHub nor fake
 * a jamnotate marker. `<\!--` renders as `<!--` in GitHub markdown.
 */
export function defuseComments(text: string): string {
  return text.replace(/<!--/g, '<\\!--');
}

export function restoreComments(text: string): string {
  return text.replace(/<\\!--/g, '<!--');
}

export function restoreMentions(text: string): string {
  return text.replace(/@\u200b/g, '@');
}

/** Collapse whitespace and cut to `max` characters, adding an ellipsis. */
export function shorten(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

function escapeMarkdownInline(text: string): string {
  return text.replace(/([\\`*_[\]<>#|~])/g, '\\$1');
}

/** Issue title: short excerpt of the selection plus the page path. */
export function issueTitle(exact: string, page: string): string {
  return shorten(`“${shorten(exact, 60)}” – ${page}`, 200);
}

/** FNV-1a 32-bit hash as 8 hex chars (stable, dependency-free). */
export function hash8(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Slug-safe page label `<label>:page:<slug>`, at most 50 characters (GitHub's label limit). */
export function pageLabel(label: string, page: string): string {
  const prefix = `${label}:page:`;
  const room = MAX_LABEL_LENGTH - prefix.length;
  let slug = page
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (slug === '') slug = 'root';
  if (slug.length > room) slug = `${slug.slice(0, room - 9).replace(/-+$/, '')}-${hash8(page)}`;
  return prefix + slug;
}

function authorLine(author: Author, page?: string): string {
  const name = escapeMarkdownInline(neutralizeMentions(author.name));
  return page ? `— ${name} · \`${page.replace(/`/g, '')}\` · via jamnotate` : `— ${name} · via jamnotate`;
}

export function serializeIssueBody(text: string, meta: Omit<ThreadMeta, 'schema'>): string {
  const full: ThreadMeta = { schema: SCHEMA_VERSION, ...meta };
  const quote = neutralizeMentions(shorten(meta.anchor.exact, 280));
  return [
    defuseComments(neutralizeMentions(text.trim())),
    '',
    FOOTER_MARKER,
    '---',
    `> ${escapeMarkdownInline(quote)}`,
    '',
    authorLine(meta.author, meta.page),
    `<!-- jamnotate:v${SCHEMA_VERSION} ${encodeHiddenJson(full)} -->`,
  ].join('\n');
}

export function serializeReplyBody(text: string, author: Author): string {
  const meta: ReplyMeta = { schema: SCHEMA_VERSION, author };
  return [
    defuseComments(neutralizeMentions(text.trim())),
    '',
    FOOTER_MARKER,
    authorLine(author),
    `<!-- jamnotate:reply:v${SCHEMA_VERSION} ${encodeHiddenJson(meta)} -->`,
  ].join('\n');
}

function lastBlock(body: string, re: RegExp): { version: number; json: unknown; index: number } | null {
  let found: { version: number; json: unknown; index: number } | null = null;
  for (const m of body.matchAll(re)) {
    try {
      found = { version: Number(m[1]), json: JSON.parse(m[2] ?? ''), index: m.index ?? 0 };
    } catch {
      // Malformed JSON: keep looking; a later valid block wins.
    }
  }
  return found;
}

/** Visible text: everything before the footer marker (or before the hidden block). */
function visibleText(body: string, blockIndex: number | null): string {
  const footer = body.lastIndexOf(FOOTER_MARKER);
  let end = body.length;
  if (footer >= 0) end = footer;
  else if (blockIndex !== null) end = blockIndex;
  return restoreComments(restoreMentions(body.slice(0, end).trim()));
}

const str = (v: unknown, max: number): string | undefined =>
  typeof v === 'string' ? v.slice(0, max) : undefined;

function readAuthor(v: unknown): Author | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const name = str(o.name, 200);
  if (!name) return null;
  const email = str(o.email, 320);
  return email ? { name, email } : { name };
}

function readAnchor(v: unknown): TextAnchor | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const exact = str(o.exact, 10_000);
  if (!exact) return null;
  const anchor: TextAnchor = { exact, prefix: str(o.prefix, 1000) ?? '', suffix: str(o.suffix, 1000) ?? '' };
  const headingId = str(o.headingId, 200);
  if (headingId) anchor.headingId = headingId;
  return anchor;
}

export interface ParsedIssueBody {
  text: string;
  /** Null when there is no readable block (hand-made or broken issue). */
  meta: ThreadMeta | null;
  /** Schema version found, if any (may be newer than this code understands). */
  version: number | null;
}

/** Parse an issue body. Never throws. Unknown future versions are read best-effort. */
export function parseIssueBody(body: string | null | undefined): ParsedIssueBody {
  const b = body ?? '';
  const block = lastBlock(b, BLOCK_RE);
  const text = visibleText(b, block?.index ?? null);
  if (!block || !block.json || typeof block.json !== 'object') {
    return { text, meta: null, version: block?.version ?? null };
  }
  const o = block.json as Record<string, unknown>;
  const anchor = readAnchor(o.anchor);
  const page = str(o.page, 1000);
  const author = readAuthor(o.author) ?? { name: 'unknown' };
  if (!anchor || !page) return { text, meta: null, version: block.version };
  const meta: ThreadMeta = { schema: block.version, page, anchor, author };
  const variant = str(o.variant, 100);
  if (variant) meta.variant = variant;
  return { text, meta, version: block.version };
}

export interface ParsedReply {
  text: string;
  author: Author;
  /** True when written through jamnotate (has a reply block). */
  viaJamnotate: boolean;
}

/** Parse a reply (issue comment). Comments written directly on GitHub fall back to the GitHub login. */
export function parseReplyBody(body: string | null | undefined, githubLogin: string): ParsedReply {
  const b = body ?? '';
  const block = lastBlock(b, REPLY_BLOCK_RE);
  const author = block ? readAuthor((block.json as Record<string, unknown> | null)?.author) : null;
  if (!block || !author)
    return { text: restoreMentions(b.trim()), author: { name: githubLogin }, viaJamnotate: false };
  return { text: visibleText(b, block.index), author, viaJamnotate: true };
}
