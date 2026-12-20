import { expect, test } from '@playwright/test';
import { openPage, resetServer } from './support/helpers';

test.beforeEach(async ({ request }) => {
  await resetServer(request, { seed: true });
});

test('open a thread, reply, resolve: the resolved pin disappears', async ({ page }) => {
  await openPage(page, '/', 'on');
  const pin = page.locator('.pin');
  await expect(pin).toHaveCount(1);
  await pin.click();
  const pop = page.locator('.card.thread');
  await expect(pop).toBeVisible();
  await expect(pop).toHaveAttribute('role', 'dialog');
  await expect(pin).toHaveAttribute('aria-expanded', 'true');
  await expect(pop.locator('.quote')).toContainText('counts the gulls on the pier');
  await expect(pop.locator('.msg').first()).toContainText('Mia Sample');
  await expect(pop.locator('.msg em')).toHaveText('standing'); // limited markdown
  await expect(pop.locator('textarea')).toBeFocused();

  await pop.locator('textarea').fill('Only the standing ones.');
  await pop.locator('button[type=submit]').click();
  await expect(pop.locator('.msg')).toHaveCount(2);
  await expect(pop.locator('.msg').nth(1)).toContainText('Demo User');
  await expect(pop.locator('.msg').nth(1)).toContainText('Only the standing ones.');

  await pop.getByRole('button', { name: 'Resolve' }).click();
  await expect(pop).toHaveCount(0);
  await expect(page.locator('.pin')).toHaveCount(0);
  await expect(page.locator('.badge')).toBeHidden();

  // The issue is closed and the reply stored.
  const res = await page.request.get('/api/jamnotate/threads/1');
  const { thread } = (await res.json()) as { thread: { state: string; replies: { body: string }[] } };
  expect(thread.state).toBe('resolved');
  expect(thread.replies.map((r) => r.body)).toEqual(['Only the standing ones.']);

  // After a reload the resolved thread stays hidden.
  await page.reload();
  await expect(page.locator('.fab.toggle')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.pin')).toHaveCount(0);
});

test('popover is keyboard navigable, focus-trapped, and Esc returns focus to the pin', async ({ page }) => {
  await openPage(page, '/', 'on');
  const pin = page.locator('.pin');
  await pin.focus();
  await page.keyboard.press('Enter');
  const pop = page.locator('.card.thread');
  await expect(pop.locator('textarea')).toBeFocused();
  // Tab through every control and wrap around inside the popover.
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    const inside = await pop.evaluate((el) => el.contains((el.getRootNode() as ShadowRoot).activeElement));
    expect(inside).toBe(true);
  }
  await page.keyboard.press('Shift+Tab');
  expect(await pop.evaluate((el) => el.contains((el.getRootNode() as ShadowRoot).activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(pop).toHaveCount(0);
  await expect(pin).toBeFocused();
  await expect(pin).toHaveAttribute('aria-expanded', 'false');
});

test('popover flips above the pin near the bottom of the viewport and stays inside horizontally', async ({
  page,
}) => {
  await page.setViewportSize({ width: 420, height: 500 });
  await openPage(page, '/', 'on');
  const pin = page.locator('.pin');
  // Push the content down, then scroll so the pin sits near the bottom edge.
  await page.addStyleTag({
    content: 'body { padding-top: 900px !important; padding-bottom: 900px !important; }',
  });
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  const before = (await pin.boundingBox())!;
  await page.evaluate((dy) => window.scrollBy(0, dy), before.y + before.height - (500 - 40));
  await expect.poll(async () => (await pin.boundingBox())!.y).toBeGreaterThan(400);
  await pin.click();
  const pop = page.locator('.card.thread');
  await expect(pop).toBeVisible();
  const pb = (await pin.boundingBox())!;
  const cb = (await pop.boundingBox())!;
  expect(cb.y + cb.height).toBeLessThanOrEqual(pb.y + 1);
  expect(cb.x).toBeGreaterThanOrEqual(0);
  expect(cb.x + cb.width).toBeLessThanOrEqual(420);
});
