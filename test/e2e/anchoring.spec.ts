import { expect, test } from '@playwright/test';
import { bundleForTest } from './support/bundle';

let script = '';
test.beforeAll(async () => {
  script = await bundleForTest('test/e2e/support/anchoring-entry.ts');
});

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.addScriptTag({ content: script });
});

type Api = {
  createAnchor: (r: Range, root: Node) => { exact: string; prefix: string; suffix: string } | null;
  resolveAnchor: (a: unknown, root: Node) => { status: string; range?: Range; method?: string };
};

test('anchors a real user selection across inline elements and re-anchors after edits', async ({ page }) => {
  await page.evaluate(() => {
    const p = document.getElementById('p3')!;
    p.innerHTML = 'On Saturdays the <em>market</em> fills the <strong>square</strong> with crates of pears.';
  });
  // Real mouse selection from "market" to "square".
  const em = page.locator('#p3 em');
  const strong = page.locator('#p3 strong');
  const a = await em.boundingBox();
  const b = await strong.boundingBox();
  await page.mouse.move(a!.x + 1, a!.y + a!.height / 2);
  await page.mouse.down();
  await page.mouse.move(b!.x + b!.width - 1, b!.y + b!.height / 2, { steps: 5 });
  await page.mouse.up();

  const result = await page.evaluate(() => {
    const api = (window as unknown as { __jamnotateAnchoring: Api }).__jamnotateAnchoring;
    const range = window.getSelection()!.getRangeAt(0);
    const anchor = api.createAnchor(range, document.body)!;
    const p = document.getElementById('p3')!;
    p.innerHTML =
      'Now on Saturdays the <em>big market</em> fills the <strong>square</strong> with crates of pears.';
    const res = api.resolveAnchor(anchor, document.body);
    return { anchor, status: res.status, text: res.range?.toString(), method: res.method };
  });
  expect(result.anchor.exact).toBe('market fills the square');
  expect(result.status).toBe('anchored');
  expect(result.text).toBe('market fills the square');
});

test('orphans deleted text in a real browser', async ({ page }) => {
  const status = await page.evaluate(() => {
    const api = (window as unknown as { __jamnotateAnchoring: Api }).__jamnotateAnchoring;
    const p = document.getElementById('p2')!;
    const range = document.createRange();
    range.selectNodeContents(p);
    const anchor = api.createAnchor(range, document.body);
    p.remove();
    return api.resolveAnchor(anchor, document.body).status;
  });
  expect(status).toBe('orphaned');
});
