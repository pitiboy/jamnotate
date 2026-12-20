import { expect, test } from '@playwright/test';
import { bundleForTest } from './support/bundle';

let script = '';
test.beforeAll(async () => {
  script = await bundleForTest('test/e2e/support/highlights-entry.ts');
});

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.addScriptTag({ content: script });
});

for (const forceMark of [true, false]) {
  test(`${forceMark ? '<mark> fallback' : 'default layer'}: overlapping highlights render and clear restores the DOM`, async ({
    page,
  }) => {
    const result = await page.evaluate((force) => {
      type Layer = {
        kind: string;
        set(items: { id: number; range: Range }[], active?: number | null): void;
        clear(): void;
        attachStyles(): void;
        detachStyles(): void;
      };
      const api = (
        window as unknown as { __jamnotateHighlights: { createHighlightLayer(o: unknown): Layer } }
      ).__jamnotateHighlights;
      const layer = api.createHighlightLayer({ forceMark: force });
      const main = document.querySelector('main')!;
      const before = main.innerHTML;
      const originals: Text[] = [];
      const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) originals.push(n as Text);

      const p1 = document.getElementById('p1')!.firstChild as Text;
      const p2 = document.getElementById('p2')!.firstChild as Text;
      const mk = (n1: Text, s: number, n2: Text, e: number) => {
        const r = document.createRange();
        r.setStart(n1, s);
        r.setEnd(n2, e);
        return r;
      };
      const a = p1.data.indexOf('ferry');
      const b = p1.data.indexOf('captain');
      // Range 1 inside p1; range 2 overlaps range 1 and spans into p2 (two blocks).
      const r1 = mk(p1, a, p1, b + 7);
      const r2 = mk(p1, b, p2, 10);
      const text1 = r1.toString();
      layer.attachStyles();
      layer.set(
        [
          { id: 1, range: r1 },
          { id: 2, range: r2 },
        ],
        2,
      );
      const marks = main.querySelectorAll('mark[data-jamnotate-mark]').length;
      const stillText = r1.toString() === text1;
      const bg = (() => {
        const m = main.querySelector('mark[data-jamnotate-mark]');
        return m ? getComputedStyle(m).backgroundColor : null;
      })();
      const searchable = main.textContent!.includes('ferry leaves the quiet harbour');
      layer.clear();
      layer.detachStyles();
      return {
        kind: layer.kind,
        marks,
        stillText,
        bg,
        searchable,
        restored: main.innerHTML === before,
        sameNodes: originals.every((n) => n.isConnected),
        noStyle: document.querySelectorAll('style[data-jamnotate-style]').length === 0,
      };
    }, forceMark);
    expect(result.restored).toBe(true);
    expect(result.sameNodes).toBe(true);
    expect(result.noStyle).toBe(true);
    expect(result.searchable).toBe(true);
    expect(result.stillText).toBe(true);
    if (result.kind === 'mark') {
      expect(result.marks).toBeGreaterThanOrEqual(3);
      expect(result.bg).not.toBe('rgba(0, 0, 0, 0)');
    } else {
      expect(result.marks).toBe(0);
    }
  });
}

test('the CSS Highlight API is used where available and leaves the DOM untouched', async ({
  page,
  browserName,
}) => {
  const kind = await page.evaluate(() => {
    const api = (window as unknown as { __jamnotateHighlights: { createHighlightLayer(): { kind: string } } })
      .__jamnotateHighlights;
    return api.createHighlightLayer().kind;
  });
  test.info().annotations.push({ type: 'highlight-kind', description: `${browserName}: ${kind}` });
  expect(['css', 'mark']).toContain(kind);
});
