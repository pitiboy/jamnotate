/**
 * The jamnotate UI controller. All UI lives in a shadow root on a host element appended to <html>; with
 * comment mode off, nothing on the host page is changed besides that host element.
 */
import type { RuntimeConfig } from '../config';
import { errorKey, type Api } from '../api/client';
import type { I18n } from '../i18n';
import type { TextAnchor, Thread } from '../../shared/types';
import { ROOT_ATTR, buildTextIndex, createAnchor, locate, type TextIndex } from '../anchoring';
import { rangeOf } from '../anchoring/text-index';
import { createComposer, type Composer } from './composer';
import { createHighlightLayer, type HighlightLayer } from './highlights';
import { clear, h } from './dom';
import { pageId } from './page';
import { place, rangeEndRect } from './position';
import { SHADOW_CSS } from './styles';
import { createToggle, type Toggle } from './toggle';

export const MODE_KEY = 'jamnotate:mode';
const MAX_EXACT = 2000;

function readMode(): boolean {
  try {
    return localStorage.getItem(MODE_KEY) === 'on';
  } catch {
    return false;
  }
}

function writeMode(on: boolean): void {
  try {
    localStorage.setItem(MODE_KEY, on ? 'on' : 'off');
  } catch {
    // Storage may be blocked; the mode then lasts for this page view only.
  }
}

export interface ThreadView {
  thread: Thread;
  /** Normalised span in the current text index, or null when orphaned. */
  span: { start: number; end: number } | null;
  range: Range | null;
  pending?: boolean;
}

interface Draft {
  range: Range;
  anchor: TextAnchor;
}

export class App {
  readonly host: HTMLElement;
  readonly root: ShadowRoot;
  readonly layer: HTMLElement;
  private readonly toggle: Toggle;
  private mode = false;
  private page: string;
  threads: Thread[] = [];
  views: ThreadView[] = [];
  private index: TextIndex | null = null;
  private bubble: HTMLButtonElement | null = null;
  private composer: Composer | null = null;
  private draft: Draft | null = null;
  private tempId = -1;
  private readonly cleanup: (() => void)[] = [];
  private selectionTimer: ReturnType<typeof setTimeout> | null = null;
  readonly highlights: HighlightLayer;
  /** Thread emphasised in the page (open popover or hovered in the panel). */
  activeId: number | null = null;

  constructor(
    readonly config: RuntimeConfig,
    readonly api: Api,
    readonly i18n: I18n,
  ) {
    this.page = config.page ?? pageId(location.pathname);
    this.host = document.createElement('div');
    this.host.setAttribute(ROOT_ATTR, '');
    for (const [k, v] of Object.entries({
      position: 'absolute',
      top: '0',
      left: '0',
      width: '0',
      height: '0',
      margin: '0',
      padding: '0',
      border: '0',
      'z-index': '2147483000',
      display: 'block',
    })) {
      this.host.style.setProperty(k, v, 'important');
    }
    this.root = this.host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = SHADOW_CSS;
    this.toggle = createToggle(i18n, config.position, () => this.setMode(!this.mode));
    this.layer = h('div', { class: 'layer' });
    this.highlights = createHighlightLayer({ forceMark: config.highlightMode === 'mark' });
    this.root.append(style, this.layer, this.toggle.element);
  }

  get currentPage(): string {
    return this.page;
  }

  get isOn(): boolean {
    return this.mode;
  }

  start(): void {
    document.documentElement.append(this.host);
    this.setMode(readMode(), false);
    void this.load();
  }

  destroy(): void {
    this.setMode(false, false);
    this.host.remove();
  }

  async load(): Promise<void> {
    try {
      this.threads = await this.api.listThreads(this.page);
    } catch {
      this.threads = [];
    }
    this.refresh();
  }

  setMode(on: boolean, persist = true): void {
    if (persist) writeMode(on);
    if (on !== this.mode) {
      this.mode = on;
      if (on) this.activate();
      else this.deactivate();
    }
    this.toggle.setOn(on);
    this.refresh();
  }

  private listen<K extends keyof DocumentEventMap>(
    target: Document | Window,
    type: K,
    fn: (e: DocumentEventMap[K]) => void,
    opts?: AddEventListenerOptions,
  ): void {
    target.addEventListener(type, fn as EventListener, opts);
    this.cleanup.push(() => target.removeEventListener(type, fn as EventListener, opts));
  }

  private activate(): void {
    this.highlights.attachStyles();
    const onSelect = (): void => {
      if (this.selectionTimer) clearTimeout(this.selectionTimer);
      this.selectionTimer = setTimeout(() => this.onSelection(), 120);
    };
    this.listen(document, 'mouseup', onSelect);
    this.listen(document, 'keyup', onSelect);
    this.listen(document, 'touchend', onSelect, { passive: true });
    this.listen(document, 'selectionchange', onSelect);
    this.listen(document, 'mousedown', (e) => {
      if (!e.composedPath().includes(this.host)) this.hideBubble();
    });
    this.listen(window, 'resize', () => this.position());
  }

  private deactivate(): void {
    for (const fn of this.cleanup.splice(0)) fn();
    if (this.selectionTimer) clearTimeout(this.selectionTimer);
    this.hideBubble();
    this.closeComposer();
    this.highlights.clear();
    this.highlights.detachStyles();
    clear(this.layer);
    this.index = null;
  }

  /** Re-resolve anchors and re-render everything that depends on threads and mode. */
  refresh(): void {
    this.toggle.setCount(this.threads.filter((t) => t.state === 'open').length);
    if (!this.mode) return;
    // Remove marks first so the text index sees the original DOM, then resolve and highlight again.
    this.highlights.clear();
    this.resolveAll();
    this.highlights.set(
      this.visibleViews().map((v) => ({ id: v.thread.id, range: v.range as Range })),
      this.activeId,
    );
    this.renderPins();
  }

  resolveAll(): void {
    const index = buildTextIndex(document.body);
    this.index = index;
    this.views = this.threads.map((thread) => {
      const span = thread.anchor ? locate(index, thread.anchor) : null;
      const range = span ? rangeOf(index, span.start, span.end) : null;
      return { thread, span: span ? { start: span.start, end: span.end } : null, range };
    });
    this.views.sort((a, b) => (a.span?.start ?? Infinity) - (b.span?.start ?? Infinity));
  }

  visibleViews(): ThreadView[] {
    return this.views.filter((v) => v.range && v.thread.state === 'open');
  }

  private renderPins(): void {
    for (const p of Array.from(this.layer.querySelectorAll('.pin'))) p.remove();
    this.visibleViews().forEach((v, i) => {
      const pin = h('button', {
        class: 'pin',
        text: String(i + 1),
        attrs: {
          type: 'button',
          'data-thread': v.thread.id,
          'data-state': v.thread.state,
          'data-pending': v.pending ? true : null,
          'aria-label': this.i18n.t('thread.pin', { n: i + 1, author: v.thread.author.name }),
        },
      });
      this.layer.append(pin);
    });
    this.position();
  }

  /** Recompute positions of pins and open cards. */
  position(): void {
    const origin = this.layer.getBoundingClientRect();
    const byId = new Map(this.views.map((v) => [String(v.thread.id), v]));
    const placed: { x: number; y: number }[] = [];
    for (const pin of Array.from(this.layer.querySelectorAll<HTMLElement>('.pin'))) {
      const v = byId.get(pin.dataset.thread ?? '');
      const rect = v?.range ? rangeEndRect(v.range) : null;
      if (!rect) {
        pin.hidden = true;
        continue;
      }
      pin.hidden = false;
      let x = rect.right - origin.left;
      const y = rect.top + (rect.bottom - rect.top) / 2 - origin.top;
      // Avoid exact overlap of pins that end at the same spot.
      while (placed.some((p) => Math.abs(p.x - x) < 20 && Math.abs(p.y - y) < 20)) x += 22;
      placed.push({ x, y });
      pin.style.left = `${Math.round(x)}px`;
      pin.style.top = `${Math.round(y)}px`;
    }
  }

  // ---- selection bubble and composer ----

  private currentSelection(): Range | null {
    const sel = document.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    const range = sel.getRangeAt(0);
    const container = range.commonAncestorContainer;
    if (!document.body.contains(container) || this.host.contains(container)) return null;
    return range;
  }

  private onSelection(): void {
    if (!this.mode || this.composer) return;
    const range = this.currentSelection();
    if (!range) {
      if (!this.root.activeElement) this.hideBubble();
      return;
    }
    const anchor = createAnchor(range, document.body);
    if (!anchor) return this.hideBubble();
    this.draft = { range: range.cloneRange(), anchor };
    this.showBubble(range);
  }

  private showBubble(range: Range): void {
    const rect = rangeEndRect(range);
    if (!rect) return;
    if (!this.bubble) {
      this.bubble = h('button', {
        class: 'bubble',
        text: this.i18n.t('bubble.comment'),
        attrs: { type: 'button' },
        on: {
          // Keep the page selection while clicking the bubble.
          mousedown: (e) => e.preventDefault(),
          click: () => this.openComposer(),
        },
      });
      this.layer.append(this.bubble);
    }
    place(this.bubble, rect, this.layer, 6);
  }

  hideBubble(): void {
    this.bubble?.remove();
    this.bubble = null;
  }

  private openComposer(): void {
    const draft = this.draft;
    if (!draft) return;
    this.hideBubble();
    this.closeComposer();
    const composer = createComposer({
      i18n: this.i18n,
      quote: draft.anchor.exact,
      label: 'composer.label',
      submitLabel: 'composer.submit',
      placeholder: 'composer.placeholder',
      ...(draft.anchor.exact.length > MAX_EXACT ? { blockedBy: 'error.selectionTooLong' as const } : {}),
      onSubmit: (text) => void this.submitThread(draft, text, composer),
      onCancel: () => this.closeComposer(),
    });
    this.composer = composer;
    this.layer.append(composer.element);
    const rect = rangeEndRect(draft.range);
    if (rect) place(composer.element, rect, this.layer);
    composer.focus();
  }

  closeComposer(): void {
    this.composer?.element.remove();
    this.composer = null;
  }

  private async submitThread(draft: Draft, text: string, composer: Composer): Promise<void> {
    composer.setBusy(true);
    composer.setError(null);
    // Optimistic pin while the issue is created.
    const now = new Date().toISOString();
    const temp: Thread = {
      id: this.tempId--,
      page: this.page,
      anchor: draft.anchor,
      body: text,
      author: { name: '…' },
      createdAt: now,
      updatedAt: now,
      state: 'open',
      replyCount: 0,
    };
    this.threads = [...this.threads, temp];
    this.refresh();
    const tempPin = this.layer.querySelector<HTMLElement>(`.pin[data-thread="${temp.id}"]`);
    tempPin?.setAttribute('data-pending', '');
    try {
      const created = await this.api.createThread({ page: this.page, anchor: draft.anchor, body: text });
      this.threads = this.threads.map((t) => (t.id === temp.id ? created : t));
      this.closeComposer();
      document.getSelection()?.removeAllRanges();
    } catch (e) {
      this.threads = this.threads.filter((t) => t.id !== temp.id);
      composer.setBusy(false);
      composer.setError(errorKey(e));
    }
    this.refresh();
  }
}
