/**
 * Anchoring: create a Text Quote Selector from a DOM Range, and resolve it back to a Range in the current
 * DOM (exact unique match, context disambiguation, fuzzy fallback, else orphaned). No UI.
 */
import type { TextAnchor } from '../../shared/types';
import { MAX_PATTERN, bestMatches, bitapSearch, similarity } from './fuzzy';
import { buildTextIndex, positionOf, rangeOf, type TextIndex } from './text-index';

export { buildTextIndex, ROOT_ATTR, type TextIndex } from './text-index';

export const CONTEXT_LENGTH = 32;
export const FUZZY_THRESHOLD = 0.75;

export type Resolution =
  | {
      status: 'anchored';
      range: Range;
      start: number;
      end: number;
      method: 'exact' | 'context' | 'fuzzy';
      score: number;
    }
  | { status: 'orphaned' };

const HEADING_SELECTOR = 'h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]';

function headingIdBefore(root: Node, node: Node): string | undefined {
  const scope = root as ParentNode;
  if (typeof scope.querySelectorAll !== 'function') return undefined;
  let found: string | undefined;
  for (const h of Array.from(scope.querySelectorAll(HEADING_SELECTOR))) {
    const pos = h.compareDocumentPosition(node);
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING || pos & Node.DOCUMENT_POSITION_CONTAINED_BY) found = h.id;
    else break;
  }
  return found;
}

/** Build an anchor for `range`. Returns null for an empty (whitespace-only) selection. */
export function createAnchor(
  range: Range,
  root: Node,
  index: TextIndex = buildTextIndex(root),
): TextAnchor | null {
  let s = positionOf(index, range.startContainer, range.startOffset);
  let e = positionOf(index, range.endContainer, range.endOffset);
  const t = index.text;
  while (s < e && t[s] === ' ') s++;
  while (e > s && t[e - 1] === ' ') e--;
  if (s >= e) return null;
  const anchor: TextAnchor = {
    exact: t.slice(s, e),
    prefix: t.slice(Math.max(0, s - CONTEXT_LENGTH), s),
    suffix: t.slice(e, e + CONTEXT_LENGTH),
  };
  const startNode = index.nodes[index.charNode[s] as number];
  const headingId = startNode ? headingIdBefore(root, startNode) : undefined;
  if (headingId) anchor.headingId = headingId;
  return anchor;
}

function commonSuffix(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++;
  return n;
}

function commonPrefix(a: string, b: string): number {
  let n = 0;
  while (n < a.length && n < b.length && a[n] === b[n]) n++;
  return n;
}

function contextScore(text: string, anchor: TextAnchor, start: number, end: number): number {
  const before = text.slice(Math.max(0, start - CONTEXT_LENGTH), start);
  const after = text.slice(end, end + CONTEXT_LENGTH);
  const max = anchor.prefix.length + anchor.suffix.length;
  return max === 0 ? 0 : (commonSuffix(before, anchor.prefix) + commonPrefix(after, anchor.suffix)) / max;
}

function allIndexes(text: string, needle: string): number[] {
  const out: number[] = [];
  for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + 1)) out.push(i);
  return out;
}

const maxErrorsFor = (len: number): number => Math.floor(len * 0.25);

interface Span {
  start: number;
  end: number;
}

function trimSpan(text: string, span: Span): Span {
  let { start, end } = span;
  while (start < end && text[start] === ' ') start++;
  while (end > start && text[end - 1] === ' ') end--;
  return { start, end };
}

function fuzzyCandidates(text: string, anchor: TextAnchor): Span[] {
  const exact = anchor.exact;
  const n = exact.length;
  const spans: Span[] = [];
  const head = exact.slice(0, MAX_PATTERN);
  const tail = exact.slice(-MAX_PATTERN);
  const heads = bestMatches(bitapSearch(text, head, maxErrorsFor(head.length)), 12, head.length);
  if (n <= MAX_PATTERN) {
    const slack = maxErrorsFor(n);
    for (const h of heads) {
      for (let len = n - slack; len <= n + slack; len++) {
        if (len > 0) spans.push({ start: Math.max(0, h.end + 1 - len), end: h.end + 1 });
      }
    }
  } else {
    for (const h of heads) {
      const start = Math.max(0, h.end + 1 - head.length);
      const limit = Math.min(text.length, start + Math.ceil(n * 1.5) + MAX_PATTERN);
      const window = text.slice(start, limit);
      const [t] = bestMatches(bitapSearch(window, tail, maxErrorsFor(tail.length)), 1, 1);
      spans.push(t ? { start, end: start + t.end + 1 } : { start, end: Math.min(text.length, start + n) });
    }
    const tails = bestMatches(bitapSearch(text, tail, maxErrorsFor(tail.length)), 12, tail.length);
    for (const t of tails) spans.push({ start: Math.max(0, t.end + 1 - n), end: t.end + 1 });
  }
  // Context: text between the prefix and the suffix.
  const pre = anchor.prefix.slice(-MAX_PATTERN).trim();
  const suf = anchor.suffix.slice(0, MAX_PATTERN).trim();
  if (pre.length >= 8 && suf.length >= 8) {
    const pres = bestMatches(bitapSearch(text, pre, maxErrorsFor(pre.length)), 8, pre.length);
    const sufs = bestMatches(bitapSearch(text, suf, maxErrorsFor(suf.length)), 8, suf.length);
    for (const p of pres) {
      for (const s of sufs) {
        const start = p.end + 1;
        const end = s.end + 1 - suf.length;
        if (end > start && end - start <= n * 2) spans.push({ start, end });
      }
    }
  }
  return spans;
}

/** Find the anchor's normalised span in `index`, or null if orphaned. */
export function locate(
  index: TextIndex,
  anchor: TextAnchor,
): { start: number; end: number; method: 'exact' | 'context' | 'fuzzy'; score: number } | null {
  const text = index.text;
  const exact = anchor.exact;
  if (!exact) return null;
  const hits = allIndexes(text, exact);
  if (hits.length === 1) return { start: hits[0]!, end: hits[0]! + exact.length, method: 'exact', score: 1 };
  if (hits.length > 1) {
    let best = hits[0]!;
    let bestScore = -1;
    for (const h of hits) {
      const sc = contextScore(text, anchor, h, h + exact.length);
      if (sc > bestScore) {
        best = h;
        bestScore = sc;
      }
    }
    return { start: best, end: best + exact.length, method: 'context', score: bestScore };
  }
  let best: { start: number; end: number; score: number } | null = null;
  const seen = new Set<string>();
  for (const raw of fuzzyCandidates(text, anchor)) {
    const span = trimSpan(text, raw);
    const key = `${span.start}:${span.end}`;
    if (span.end <= span.start || seen.has(key)) continue;
    seen.add(key);
    const sim = similarity(text.slice(span.start, span.end), exact);
    const score = sim + contextScore(text, anchor, span.start, span.end) * 0.01;
    if (sim >= FUZZY_THRESHOLD && (!best || score > best.score)) best = { ...span, score };
  }
  return best ? { start: best.start, end: best.end, method: 'fuzzy', score: Math.min(1, best.score) } : null;
}

/** Resolve an anchor to a Range in the current DOM under `root`. */
export function resolveAnchor(
  anchor: TextAnchor,
  root: Node,
  index: TextIndex = buildTextIndex(root),
): Resolution {
  const found = locate(index, anchor);
  if (!found) return { status: 'orphaned' };
  const range = rangeOf(index, found.start, found.end);
  return range ? { status: 'anchored', range, ...found } : { status: 'orphaned' };
}
