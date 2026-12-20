import type { APIRequestContext, Page } from '@playwright/test';

export async function resetServer(
  request: APIRequestContext,
  opts: { seed?: boolean; autoclose?: boolean } = {},
): Promise<void> {
  const q = new URLSearchParams({ seed: opts.seed ? '1' : '0', autoclose: opts.autoclose ? '1' : '0' });
  await request.post(`/__reset?${q.toString()}`);
}

/** Open a demo page with a clean localStorage (comment mode off). */
export async function openPage(page: Page, path = '/', mode: 'on' | 'off' = 'off'): Promise<void> {
  await page.addInitScript((m) => {
    if (!sessionStorage.getItem('jn-init')) {
      localStorage.setItem('jamnotate:mode', m);
      sessionStorage.setItem('jn-init', '1');
    }
  }, mode);
  await page.goto(path);
  await page.locator('[data-jamnotate-root]').waitFor({ state: 'attached' });
}

/** WCAG contrast ratio of two CSS rgb() colours. */
export function contrast(a: string, b: string): number {
  const lum = (c: string): number => {
    const [r, g, bl] = (c.match(/[\d.]+/g) ?? [])
      .slice(0, 3)
      .map(Number)
      .map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

/** Select the text `needle` inside the element matching `selector` (programmatic, like a user would). */
export async function selectText(page: Page, selector: string, needle: string): Promise<void> {
  await page.evaluate(
    ([sel, text]) => {
      const el = document.querySelector(sel!)!;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const t = n as Text;
        const i = t.data.indexOf(text!);
        if (i >= 0) {
          const r = document.createRange();
          r.setStart(t, i);
          r.setEnd(t, i + text!.length);
          const s = window.getSelection()!;
          s.removeAllRanges();
          s.addRange(r);
          document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
          return;
        }
      }
      throw new Error(`text not found: ${text}`);
    },
    [selector, needle] as const,
  );
}

/** Create a thread directly through the mock gateway (same-origin headers). */
export async function createThread(
  request: APIRequestContext,
  baseURL: string,
  exact: string,
  body = 'A made-up comment.',
  page = '/',
): Promise<number> {
  const res = await request.post('/api/jamnotate/threads', {
    headers: { origin: new URL(baseURL).origin, 'content-type': 'application/json' },
    data: { page, anchor: { exact, prefix: '', suffix: '' }, body },
  });
  if (!res.ok()) throw new Error(`create failed: ${res.status()}`);
  return ((await res.json()) as { thread: { id: number } }).thread.id;
}
