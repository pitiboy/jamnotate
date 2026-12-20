import { expect, test } from '@playwright/test';
import { contrast, openPage, resetServer } from './support/helpers';

test.beforeEach(async ({ request }) => {
  await resetServer(request, { seed: true });
});

test('toggle is off by default, shows the open-thread count and leaves the page untouched', async ({
  page,
}) => {
  const before = await page.request.get('/').then((r) => r.text());
  expect(before).toContain('The quiet harbour');
  await openPage(page);
  const toggle = page.locator('.fab.toggle');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await expect(toggle).toHaveAttribute('aria-label', 'Comment mode, 1 open thread');
  await expect(page.locator('.badge')).toHaveText('1');
  // Only the host element was added; no marks, no styles in the light DOM.
  expect(await page.locator('body mark, head style[data-jamnotate-style]').count()).toBe(0);
  expect(await page.evaluate(() => document.body.querySelectorAll('[data-jamnotate-root]').length)).toBe(0);
});

test('toggle is keyboard accessible and remembers its state', async ({ page }) => {
  await openPage(page);
  const toggle = page.locator('.fab.toggle');
  await toggle.focus();
  await expect(toggle).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle).toHaveAttribute('title', 'Turn comment mode off');
  expect(await page.evaluate(() => localStorage.getItem('jamnotate:mode'))).toBe('on');
  await page.reload();
  await expect(page.locator('.fab.toggle')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.fab.toggle').focus();
  await page.keyboard.press('Space');
  await expect(page.locator('.fab.toggle')).toHaveAttribute('aria-pressed', 'false');
});

test('toggle has sufficient contrast and a visible focus ring', async ({ page }) => {
  await openPage(page);
  const toggle = page.locator('.fab.toggle');
  const colors = await toggle.evaluate((el) => {
    const s = getComputedStyle(el);
    return { fg: s.color, bg: s.backgroundColor };
  });
  expect(contrast(colors.fg, colors.bg)).toBeGreaterThanOrEqual(4.5);
  // The toggle is reachable with the keyboard (it comes after the page content).
  for (let i = 0; i < 10 && !(await toggle.evaluate((el) => el.matches(':focus'))); i++) {
    await page.keyboard.press('Tab');
  }
  await expect(toggle).toBeFocused();
  const outline = await toggle.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe('none');
});

test('toggle is hidden when printing', async ({ page }) => {
  await openPage(page);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.fab.toggle')).toBeHidden();
});
