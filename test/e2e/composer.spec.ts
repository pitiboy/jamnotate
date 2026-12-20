import { expect, test } from '@playwright/test';
import { openPage, resetServer, selectText } from './support/helpers';

test.beforeEach(async ({ request }) => {
  await resetServer(request);
});

test('select text, comment, issue created via the mock gateway, pin appears', async ({ page }) => {
  await openPage(page, '/', 'on');
  await selectText(page, '#p3', 'crates of pears');
  const bubble = page.locator('.bubble');
  await expect(bubble).toHaveText('Comment');
  await bubble.click();
  const textarea = page.locator('.composer textarea');
  await expect(textarea).toBeFocused();
  await expect(page.locator('.composer .quote')).toContainText('crates of pears');
  await textarea.fill('Are they **ripe** pears?');
  await page.keyboard.press('Control+Enter');
  await expect(page.locator('.composer')).toHaveCount(0);
  const pin = page.locator('.pin');
  await expect(pin).toHaveCount(1);
  await expect(pin).toHaveAttribute('aria-label', 'Thread 1: Demo User');
  await expect(page.locator('.badge')).toHaveText('1');

  const res = await page.request.get('/api/jamnotate/threads?page=/');
  const { threads } = (await res.json()) as { threads: { anchor: { exact: string }; body: string }[] };
  expect(threads).toHaveLength(1);
  expect(threads[0]!.anchor.exact).toBe('crates of pears');
  expect(threads[0]!.body).toBe('Are they **ripe** pears?');

  // Pin is placed at the end of the selection.
  const pinBox = await pin.boundingBox();
  const textBox = await page.locator('#p3').boundingBox();
  expect(pinBox!.y).toBeGreaterThan(textBox!.y - 15);
  expect(pinBox!.y).toBeLessThan(textBox!.y + textBox!.height);
});

test('Esc cancels the composer and nothing is created', async ({ page }) => {
  await openPage(page, '/', 'on');
  await selectText(page, '#p1', 'small blue notebook');
  await page.locator('.bubble').click();
  await page.locator('.composer textarea').fill('draft');
  await page.keyboard.press('Escape');
  await expect(page.locator('.composer')).toHaveCount(0);
  await expect(page.locator('.pin')).toHaveCount(0);
});

test('shows an error and retries after a failed request', async ({ page }) => {
  await openPage(page, '/', 'on');
  let failed = false;
  await page.route('**/api/jamnotate/threads', async (route) => {
    if (route.request().method() === 'POST' && !failed) {
      failed = true;
      await route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({ error: { code: 'upstream_error', message: 'Storage unavailable' } }),
      });
      return;
    }
    await route.fallback();
  });
  await selectText(page, '#p2', 'better than people');
  await page.locator('.bubble').click();
  await page.locator('.composer textarea').fill('Nice line.');
  await page.locator('.composer button[type=submit]').click();
  await expect(page.locator('.composer .error')).toHaveText('Comments are not available right now.');
  await expect(page.locator('.pin')).toHaveCount(0);
  const submit = page.locator('.composer button[type=submit]');
  await expect(submit).toHaveText('Retry');
  await submit.click();
  await expect(page.locator('.composer')).toHaveCount(0);
  await expect(page.locator('.pin')).toHaveCount(1);
});

test('no bubble when comment mode is off', async ({ page }) => {
  await openPage(page, '/', 'off');
  await selectText(page, '#p3', 'crates of pears');
  await page.waitForTimeout(300);
  await expect(page.locator('.bubble')).toHaveCount(0);
});

test('mouse selection shows the bubble', async ({ page }) => {
  await openPage(page, '/', 'on');
  const p = page.locator('#p4');
  const box = (await p.boundingBox())!;
  await page.mouse.move(box.x + 2, box.y + 8);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + 8, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('.bubble')).toBeVisible();
});

test.describe('touch', () => {
  test.use({ hasTouch: true, isMobile: false });

  test('a selection without mouse events (touch long-press) shows the bubble', async ({ page }) => {
    await openPage(page, '/', 'on');
    await page.evaluate(() => {
      const t = document.querySelector('#p3')!.firstChild as Text;
      const r = document.createRange();
      r.setStart(t, t.data.indexOf('market'));
      r.setEnd(t, t.data.indexOf('market') + 6);
      window.getSelection()!.addRange(r); // fires selectionchange only
    });
    const bubble = page.locator('.bubble');
    await expect(bubble).toBeVisible();
    await bubble.tap();
    await expect(page.locator('.composer textarea')).toBeVisible();
  });
});

test('comment mode highlights threads and turning it off removes every trace', async ({ page, request }) => {
  await resetServer(request, { seed: true });
  await openPage(page, '/', 'on');
  await expect(page.locator('.pin')).toHaveCount(1);
  const on = await page.evaluate(() => ({
    css:
      (globalThis as unknown as { CSS: { highlights?: { has(n: string): boolean } } }).CSS.highlights?.has(
        'jamnotate',
      ) ?? false,
    marks: document.querySelectorAll('mark[data-jamnotate-mark]').length,
    style: document.querySelectorAll('style[data-jamnotate-style]').length,
  }));
  expect(on.css || on.marks > 0).toBe(true);
  expect(on.style).toBe(1);
  await page.locator('.fab.toggle').click();
  const off = await page.evaluate(() => ({
    css:
      (globalThis as unknown as { CSS: { highlights?: { has(n: string): boolean } } }).CSS.highlights?.has(
        'jamnotate',
      ) ?? false,
    marks: document.querySelectorAll('mark[data-jamnotate-mark]').length,
    style: document.querySelectorAll('style[data-jamnotate-style]').length,
  }));
  expect(off).toEqual({ css: false, marks: 0, style: 0 });
  await expect(page.locator('.pin')).toHaveCount(0);
});

test('mark fallback mode highlights and restores the page', async ({ page, request }) => {
  await resetServer(request, { seed: true });
  await page.addInitScript(() => {
    (window as unknown as { JAMNOTATE_CONFIG: unknown }).JAMNOTATE_CONFIG = { highlightMode: 'mark' };
  });
  await page.goto('/');
  const before = await page.locator('main').innerHTML();
  await page.locator('.fab.toggle').click();
  await expect(page.locator('main mark[data-jamnotate-mark]')).toHaveCount(1);
  await expect(page.locator('main mark[data-jamnotate-mark]')).toHaveText('counts the gulls on the pier');
  await page.locator('.fab.toggle').click();
  expect(await page.locator('main').innerHTML()).toBe(before);
});
