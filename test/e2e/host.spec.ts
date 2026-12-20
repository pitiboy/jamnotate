import { expect, test } from '@playwright/test';
import { createThread, openPage, resetServer } from './support/helpers';

test.beforeEach(async ({ request }) => {
  await resetServer(request);
});

test('SPA: late content is anchored, navigation switches pages, back restores', async ({
  page,
  request,
  baseURL,
}) => {
  await createThread(request, baseURL!, 'blink back twice', 'Who taught them?', '/spa');
  await createThread(request, baseURL!, 'sardines on Sundays', 'Only Sundays?', '/spa/second');
  await openPage(page, '/spa/', 'on');
  // Content renders 300 ms after load; the pin appears once it is there.
  await expect(page.locator('.pin')).toHaveCount(1);
  await expect(page.locator('.badge')).toHaveText('1');

  await page.getByRole('link', { name: 'Second page' }).click();
  await expect(page).toHaveURL(/\/spa\/second$/);
  await expect(page.locator('#s2')).toContainText('sardines');
  await expect(page.locator('.pin')).toHaveCount(1);
  await page.locator('.pin').click();
  await expect(page.locator('.card.thread')).toContainText('Only Sundays?');
  await page.keyboard.press('Escape');

  await page.goBack();
  await expect(page).toHaveURL(/\/spa\/$/);
  await expect(page.locator('#s2')).toContainText('blink back twice');
  await page.locator('.pin').click();
  await expect(page.locator('.card.thread')).toContainText('Who taught them?');
});

test('SPA: the jamnotate:navigate event and JamNotate.navigate() switch pages', async ({
  page,
  request,
  baseURL,
}) => {
  await createThread(request, baseURL!, 'counts the gulls', 'x', '/custom-id');
  await openPage(page, '/', 'on');
  await expect(page.locator('.pin')).toHaveCount(0);
  await page.evaluate(() =>
    window.dispatchEvent(new CustomEvent('jamnotate:navigate', { detail: { page: '/custom-id' } })),
  );
  await expect(page.locator('.pin')).toHaveCount(1);
  await page.evaluate(() =>
    (window as unknown as { JamNotate: { navigate(p?: string): void } }).JamNotate.navigate('/'),
  );
  await expect(page.locator('.pin')).toHaveCount(0);
});

test('host styles do not bleed into the UI', async ({ page }) => {
  const measure = async () =>
    page.locator('.fab.toggle').evaluate((el) => {
      const s = getComputedStyle(el);
      return {
        fontSize: s.fontSize,
        fontFamily: s.fontFamily,
        borderStyle: s.borderTopStyle,
        borderRadius: s.borderTopLeftRadius,
        boxSizing: s.boxSizing,
        letterSpacing: s.letterSpacing,
      };
    });
  await openPage(page, '/');
  const plain = await measure();
  await page.goto('/spa/');
  await page.locator('#s1').waitFor();
  const hostile = await measure();
  expect(hostile).toEqual(plain);
  expect(hostile.borderStyle).toBe('solid');
  expect(hostile.fontFamily).not.toContain('Courier');
});

test('UI styles do not bleed into the host page', async ({ page }) => {
  await openPage(page, '/', 'off');
  const snapshot = () =>
    page.evaluate(() =>
      ['body', 'h1', 'p', 'nav a', 'main'].map((sel) => {
        const s = getComputedStyle(document.querySelector(sel)!);
        return [sel, s.fontFamily, s.fontSize, s.color, s.backgroundColor, s.lineHeight, s.boxSizing].join(
          '|',
        );
      }),
    );
  const before = await snapshot();
  await page.locator('.fab.toggle').click();
  await page.locator('.panel-button').click();
  expect(await snapshot()).toEqual(before);
});

test('theme follows data-theme on the host page and prefers-color-scheme', async ({ page }) => {
  await openPage(page, '/spa/');
  const host = page.locator('jamnotate-root');
  await expect(host).toHaveAttribute('data-theme', 'dark');
  await page.locator('#theme').click();
  await expect(host).toHaveAttribute('data-theme', 'light');

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('jamnotate-root')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('jamnotate-root')).toHaveAttribute('data-theme', 'light');
});

test('everything is hidden when printing, highlights included', async ({ page, request }) => {
  await resetServer(request, { seed: true });
  await page.addInitScript(() => {
    (window as unknown as { JAMNOTATE_CONFIG: unknown }).JAMNOTATE_CONFIG = { highlightMode: 'mark' };
  });
  await openPage(page, '/', 'on');
  await expect(page.locator('main mark')).toHaveCount(1);
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.fab.toggle')).toBeHidden();
  await expect(page.locator('.pin')).toBeHidden();
  const bg = await page.locator('main mark').evaluate((m) => getComputedStyle(m).backgroundColor);
  expect(bg).toBe('rgba(0, 0, 0, 0)');
});
