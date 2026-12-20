/** Positioning helpers. Floating elements live in a layer whose origin is the document's (0, 0). */

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Viewport rectangle of the end of a range (last line box), or null when it has no layout. */
export function rangeEndRect(range: Range): Box | null {
  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0 || r.height > 0);
  const r = rects[rects.length - 1] ?? range.getBoundingClientRect();
  if (!r || (r.width === 0 && r.height === 0 && r.top === 0 && r.left === 0)) return null;
  return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}

export function rangeStartRect(range: Range): Box | null {
  const r = Array.from(range.getClientRects()).find((x) => x.width > 0 || x.height > 0);
  return r ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null;
}

/** Offset of the layer origin in viewport coordinates (normally -scroll). */
export function layerOrigin(layer: Element): { x: number; y: number } {
  const r = layer.getBoundingClientRect();
  return { x: r.left, y: r.top };
}

/**
 * Place a floating element near `anchor` (viewport box): below it if it fits, otherwise above; clamped
 * horizontally into the viewport. Coordinates are written relative to the layer.
 */
export function place(el: HTMLElement, anchor: Box, layer: Element, gap = 8): void {
  el.style.left = '0px';
  el.style.top = '0px';
  const w = el.offsetWidth;
  const hgt = el.offsetHeight;
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  let top = anchor.bottom + gap;
  if (top + hgt > vh - gap && anchor.top - gap - hgt >= gap) top = anchor.top - gap - hgt;
  let left = Math.min(Math.max(gap, anchor.left), Math.max(gap, vw - w - gap));
  if (!Number.isFinite(left)) left = gap;
  const o = layerOrigin(layer);
  el.style.left = `${Math.round(left - o.x)}px`;
  el.style.top = `${Math.round(top - o.y)}px`;
}
