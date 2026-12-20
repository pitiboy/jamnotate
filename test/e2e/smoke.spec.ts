import { expect, test } from '@playwright/test';

test('demo page loads the bundle with runtime config', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('h1')).toHaveText('The quiet harbour');
  const info = await page.evaluate(() => {
    const api = (window as unknown as { JamNotate?: { version: string; config: { locale: string } } })
      .JamNotate;
    return api ? { version: api.version, locale: api.config.locale } : null;
  });
  expect(info?.version).toMatch(/^\d+\.\d+\.\d+/);
  expect(info?.locale).toBe('en');
});

test('mock gateway answers /me', async ({ request }) => {
  const res = await request.get('/api/jamnotate/me');
  expect(res.ok()).toBe(true);
  expect(await res.json()).toEqual({ user: { name: 'Demo User' } });
  const threads = await request.get('/api/jamnotate/threads?page=/');
  expect(threads.ok()).toBe(true);
});
