/**
 * Highlight rendering for thread ranges. Uses the CSS Custom Highlight API where available (no DOM
 * changes at all); otherwise wraps text in `<mark data-jamnotate-mark>` elements and records every change
 * so that `clear()` restores the original DOM exactly (same text node objects, same text).
 */
import { DOCUMENT_CSS } from './styles';

export interface HighlightItem {
  id: number;
  range: Range;
}

export interface HighlightLayer {
  readonly kind: 'css' | 'mark';
  /** Replace all highlights. `active` is emphasised. Ranges must be fresh (resolved after `clear`). */
  set(items: HighlightItem[], active?: number | null): void;
  /** Emphasise one thread without re-rendering. */
  setActive(active: number | null): void;
  clear(): void;
  /** Insert/remove the document-level highlight stylesheet. */
  attachStyles(): void;
  detachStyles(): void;
}

interface CssHighlights {
  set(name: string, h: unknown): void;
  delete(name: string): void;
}

type HighlightCtor = new (...ranges: Range[]) => unknown;

function cssApi(): { registry: CssHighlights; Highlight: HighlightCtor } | null {
  const c = (globalThis as { CSS?: { highlights?: CssHighlights } }).CSS;
  const H = (globalThis as { Highlight?: HighlightCtor }).Highlight;
  return c?.highlights && typeof H === 'function' ? { registry: c.highlights, Highlight: H } : null;
}

const STYLE_ATTR = 'data-jamnotate-style';
const NON_TEXT_PARENTS = new Set([
  'TABLE',
  'THEAD',
  'TBODY',
  'TFOOT',
  'TR',
  'UL',
  'OL',
  'DL',
  'SELECT',
  'COLGROUP',
]);

type Op = { kind: 'split'; node: Text; created: Text } | { kind: 'wrap'; mark: HTMLElement; node: Text };

function textNodesIn(range: Range): { node: Text; start: number; end: number }[] {
  const out: { node: Text; start: number; end: number }[] = [];
  const root = range.commonAncestorContainer;
  const push = (node: Text): void => {
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    if (end > start) out.push({ node, start, end });
  };
  if (root.nodeType === Node.TEXT_NODE) {
    push(root as Text);
    return out;
  }
  const doc = root.ownerDocument ?? document;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (range.intersectsNode(n)) push(n as Text);
  }
  return out;
}

export function createHighlightLayer(options: { forceMark?: boolean } = {}): HighlightLayer {
  const css = options.forceMark ? null : cssApi();
  let style: HTMLStyleElement | null = null;
  const styles = {
    attachStyles(): void {
      if (style?.isConnected) return;
      style = document.createElement('style');
      style.setAttribute(STYLE_ATTR, '');
      style.textContent = DOCUMENT_CSS;
      (document.head ?? document.documentElement).append(style);
    },
    detachStyles(): void {
      style?.remove();
      style = null;
    },
  };

  if (css) {
    let items: HighlightItem[] = [];
    const setActive = (active: number | null): void => {
      const a = items.filter((i) => i.id === active).map((i) => i.range);
      if (a.length) css.registry.set('jamnotate-active', new css.Highlight(...a));
      else css.registry.delete('jamnotate-active');
    };
    return {
      kind: 'css',
      ...styles,
      set(next, active = null) {
        items = next;
        css.registry.set('jamnotate', new css.Highlight(...next.map((i) => i.range)));
        setActive(active);
      },
      setActive,
      clear() {
        items = [];
        css.registry.delete('jamnotate');
        css.registry.delete('jamnotate-active');
      },
    };
  }

  const ops: Op[] = [];
  let marks: HTMLElement[] = [];

  const wrap = (item: HighlightItem): void => {
    for (const { node, start, end } of textNodesIn(item.range)) {
      const parent = node.parentNode;
      if (!parent || NON_TEXT_PARENTS.has((parent as Element).tagName ?? '')) continue;
      let target = node;
      let stop = end;
      if (start > 0) {
        target = node.splitText(start);
        ops.push({ kind: 'split', node, created: target });
        stop -= start;
      }
      if (stop < target.length) {
        const rest = target.splitText(stop);
        ops.push({ kind: 'split', node: target, created: rest });
      }
      const mark = document.createElement('mark');
      mark.setAttribute('data-jamnotate-mark', String(item.id));
      target.parentNode?.insertBefore(mark, target);
      mark.append(target);
      ops.push({ kind: 'wrap', mark, node: target });
      marks.push(mark);
    }
  };

  const setActive = (active: number | null): void => {
    for (const m of marks) {
      if (active !== null && m.getAttribute('data-jamnotate-mark') === String(active))
        m.setAttribute('data-active', '');
      else m.removeAttribute('data-active');
    }
  };

  const clear = (): void => {
    for (let i = ops.length - 1; i >= 0; i--) {
      const op = ops[i] as Op;
      if (op.kind === 'wrap') {
        op.mark.parentNode?.insertBefore(op.node, op.mark);
        op.mark.remove();
      } else {
        op.node.data += op.created.data;
        op.created.remove();
      }
    }
    ops.length = 0;
    marks = [];
  };

  return {
    kind: 'mark',
    ...styles,
    set(items, active = null) {
      clear();
      // Ranges stay valid while wrapping: splitText updates live ranges, and moving a text node into a
      // mark keeps boundary points that are inside that text node.
      for (const item of items) wrap(item);
      setActive(active);
    },
    setActive,
    clear,
  };
}
