/**
 * A whitespace-normalised view of the visible text under a root element, with a mapping back to DOM
 * positions. Script/style/hidden content and jamnotate's own UI are ignored.
 */

const SKIP_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'IFRAME',
  'OBJECT',
  'SVG',
  'CANVAS',
  'HEAD',
]);

const BLOCK_TAGS = new Set([
  'ADDRESS',
  'ARTICLE',
  'ASIDE',
  'BLOCKQUOTE',
  'BODY',
  'DD',
  'DETAILS',
  'DIV',
  'DL',
  'DT',
  'FIELDSET',
  'FIGCAPTION',
  'FIGURE',
  'FOOTER',
  'FORM',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'HEADER',
  'HR',
  'LI',
  'MAIN',
  'NAV',
  'OL',
  'P',
  'PRE',
  'SECTION',
  'SUMMARY',
  'TABLE',
  'TBODY',
  'TD',
  'TFOOT',
  'TH',
  'THEAD',
  'TR',
  'UL',
]);

/** Attribute that marks jamnotate's own elements (excluded from the index). */
export const ROOT_ATTR = 'data-jamnotate-root';

export interface TextIndex {
  readonly root: Node;
  /** Normalised text: whitespace runs collapsed to one space, no leading space. */
  readonly text: string;
  readonly nodes: readonly Text[];
  /** For normalised char i: index into `nodes`. */
  readonly charNode: Int32Array;
  /** For normalised char i: offset of the (first) original char in its node. */
  readonly charOffset: Int32Array;
  /** For node n: normalised index of each original offset 0..length (inclusive). */
  readonly nodeNorm: readonly Int32Array[];
}

const isSpace = (c: string): boolean => /\s/.test(c);

function makeHiddenCheck(): (el: Element | null) => boolean {
  const cache = new Map<Element, boolean>();
  const check = (el: Element | null): boolean => {
    if (!el) return false;
    const cached = cache.get(el);
    if (cached !== undefined) return cached;
    let hidden =
      SKIP_TAGS.has(el.tagName.toUpperCase()) ||
      el.hasAttribute('hidden') ||
      el.hasAttribute(ROOT_ATTR) ||
      (el as HTMLElement).inert === true;
    if (!hidden && typeof getComputedStyle === 'function' && el.isConnected) {
      const style = getComputedStyle(el);
      hidden = style.display === 'none' || style.visibility === 'hidden';
    }
    if (!hidden) hidden = check(el.parentElement);
    cache.set(el, hidden);
    return hidden;
  };
  return check;
}

function blockOf(node: Node, root: Node, cache: Map<Element, Element | Node>): Element | Node {
  let el = node.parentElement;
  const path: Element[] = [];
  while (el && el !== root) {
    const c = cache.get(el);
    if (c) {
      for (const p of path) cache.set(p, c);
      return c;
    }
    if (BLOCK_TAGS.has(el.tagName.toUpperCase())) break;
    path.push(el);
    el = el.parentElement;
  }
  const block = el ?? root;
  for (const p of path) cache.set(p, block);
  return block;
}

export function buildTextIndex(root: Node): TextIndex {
  const doc = root.ownerDocument ?? (root as Document);
  const hidden = makeHiddenCheck();
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  const nodeNorm: Int32Array[] = [];
  const chars: string[] = [];
  const charNode: number[] = [];
  const charOffset: number[] = [];
  const blockCache = new Map<Element, Element | Node>();
  let lastBlock: Element | Node | null = null;
  let lastWasSpace = true; // suppress leading whitespace

  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const node = n as Text;
    if (hidden(node.parentElement)) continue;
    const data = node.data;
    const ni = nodes.length;
    nodes.push(node);
    const map = new Int32Array(data.length + 1);
    const block = blockOf(node, root, blockCache);
    if (lastBlock !== null && block !== lastBlock && !lastWasSpace && data.length > 0) {
      // Virtual separator between blocks so words in adjacent blocks do not merge.
      chars.push(' ');
      charNode.push(ni);
      charOffset.push(0);
      lastWasSpace = true;
    }
    if (data.length > 0) lastBlock = block;
    for (let i = 0; i < data.length; i++) {
      map[i] = chars.length;
      const c = data[i] as string;
      if (isSpace(c)) {
        if (lastWasSpace) continue;
        chars.push(' ');
        lastWasSpace = true;
      } else {
        chars.push(c);
        lastWasSpace = false;
      }
      charNode.push(ni);
      charOffset.push(i);
    }
    map[data.length] = chars.length;
    nodeNorm.push(map);
  }
  return {
    root,
    text: chars.join(''),
    nodes,
    charNode: Int32Array.from(charNode),
    charOffset: Int32Array.from(charOffset),
    nodeNorm,
  };
}

/** Normalised index of a DOM boundary point (container, offset). */
export function positionOf(index: TextIndex, container: Node, offset: number): number {
  if (container.nodeType === Node.TEXT_NODE) {
    const i = index.nodes.indexOf(container as Text);
    if (i >= 0) return index.nodeNorm[i]?.[Math.min(offset, (container as Text).length)] ?? index.text.length;
  }
  // Element boundary (or a skipped text node): first indexed text node at or after the point.
  const doc = container.ownerDocument ?? (container as Document);
  const point = doc.createRange();
  point.setStart(container, offset);
  point.collapse(true);
  let lo = 0;
  let hi = index.nodes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const node = index.nodes[mid] as Text;
    // comparePoint < 0: the node starts before the point.
    if (point.comparePoint(node, 0) < 0) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  return lo < index.nodes.length ? (index.nodeNorm[lo]?.[0] ?? index.text.length) : index.text.length;
}

/** DOM range for the normalised span [start, end). */
export function rangeOf(index: TextIndex, start: number, end: number): Range | null {
  if (start < 0 || end > index.text.length || start >= end) return null;
  const doc = index.root.ownerDocument ?? (index.root as Document);
  const sNode = index.nodes[index.charNode[start] as number];
  const eNode = index.nodes[index.charNode[end - 1] as number];
  if (!sNode || !eNode) return null;
  const range = doc.createRange();
  range.setStart(sNode, index.charOffset[start] as number);
  range.setEnd(eNode, (index.charOffset[end - 1] as number) + 1);
  return range;
}
