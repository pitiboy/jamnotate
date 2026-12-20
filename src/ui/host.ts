/**
 * Host-page integration: theme detection, SPA navigation hooks and DOM change observation.
 * Everything is reversible through the returned `dispose` functions.
 */
import type { Theme } from '../../shared/config-core';

export const NAVIGATE_EVENT = 'jamnotate:navigate';
const LOCATION_EVENT = 'jamnotate:locationchange';

/** Resolve `auto` from the host's `data-theme` hook or `prefers-color-scheme`. */
export function effectiveTheme(theme: Theme): 'light' | 'dark' {
  if (theme !== 'auto') return theme;
  for (const el of [document.documentElement, document.body]) {
    const v = el?.getAttribute('data-theme');
    if (v === 'dark' || v === 'light') return v;
  }
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches
    ? 'dark'
    : 'light';
}

/** Keep `host[data-theme]` in sync with the configuration and the host page. */
export function watchTheme(host: HTMLElement, theme: Theme): () => void {
  const apply = (): void => host.setAttribute('data-theme', effectiveTheme(theme));
  apply();
  if (theme !== 'auto') return () => {};
  const mo = new MutationObserver(apply);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  if (document.body) mo.observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });
  const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  mq?.addEventListener?.('change', apply);
  return () => {
    mo.disconnect();
    mq?.removeEventListener?.('change', apply);
  };
}

/**
 * Call `onChange` when the SPA navigates: `popstate`, `hashchange` is ignored (same page), patched
 * `history.pushState` / `replaceState`, and the public `jamnotate:navigate` event.
 */
export function watchNavigation(onChange: (page?: string) => void): () => void {
  const fire = (): void => onChange();
  const custom = (e: Event): void => {
    const page = (e as CustomEvent<{ page?: unknown } | undefined>).detail?.page;
    onChange(typeof page === 'string' ? page : undefined);
  };
  const h = history;
  const origPush = h.pushState;
  const origReplace = h.replaceState;
  const wrap = (orig: History['pushState']): History['pushState'] =>
    function (this: History, ...args: Parameters<History['pushState']>) {
      const r = orig.apply(this, args);
      window.dispatchEvent(new Event(LOCATION_EVENT));
      return r;
    };
  h.pushState = wrap(origPush);
  h.replaceState = wrap(origReplace);
  window.addEventListener('popstate', fire);
  window.addEventListener(LOCATION_EVENT, fire);
  window.addEventListener(NAVIGATE_EVENT, custom);
  return () => {
    // Only restore if nobody wrapped them after us.
    if (h.pushState !== origPush) h.pushState = origPush;
    if (h.replaceState !== origReplace) h.replaceState = origReplace;
    window.removeEventListener('popstate', fire);
    window.removeEventListener(LOCATION_EVENT, fire);
    window.removeEventListener(NAVIGATE_EVENT, custom);
  };
}

export interface ContentWatcher {
  /** Run `fn` without reporting the DOM changes it makes (our own `<mark>` wrapping). */
  quietly<T>(fn: () => T): T;
  dispose(): void;
}

/** Observe late or changed page content (throttled). */
export function watchContent(target: Node, onChange: () => void, wait = 500): ContentWatcher {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const mo = new MutationObserver(() => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      onChange();
    }, wait);
  });
  const opts: MutationObserverInit = { childList: true, subtree: true, characterData: true };
  mo.observe(target, opts);
  return {
    quietly(fn) {
      mo.takeRecords();
      mo.disconnect();
      try {
        return fn();
      } finally {
        mo.takeRecords();
        mo.observe(target, opts);
      }
    },
    dispose() {
      mo.disconnect();
      if (timer) clearTimeout(timer);
    },
  };
}
