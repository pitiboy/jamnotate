import { expect, test } from '@playwright/test';
import { createThread, openPage, resetServer, selectText } from './support/helpers';

test('panel lists threads, jumps to a pin and toggles resolved threads', async ({
  page,
  request,
  baseURL,
}) => {
  await resetServer(request, { seed: true });
  const second = await createThread(request, baseURL!, 'left-handed scissors', 'Really only left-handed?');
  await openPage(page, '/', 'on');
  await page.locator('.panel-button').click();
  const panel = page.locator('.panel');
  await expect(panel).toBeVisible();
  await expect(panel.locator('.item')).toHaveCount(2);
  await expect(panel.locator('.item').nth(1)).toContainText('Really only left-handed?');

  await panel.locator('.item').nth(1).click();
  await expect(page.locator('.card.thread')).toContainText('left-handed scissors');
  await page.locator('.card.thread').getByRole('button', { name: 'Resolve' }).click();
  await expect(panel.locator('.item')).toHaveCount(1);
  await expect(page.locator('.pin')).toHaveCount(1);

  await panel.getByLabel('Show resolved').check();
  await expect(panel.locator(`.item[data-thread="${second}"]`)).toHaveAttribute('data-state', 'resolved');
  await expect(page.locator('.pin')).toHaveCount(2);
  await expect(page.locator(`.pin[data-thread="${second}"]`)).toHaveAttribute('data-state', 'resolved');

  // Reopen from the popover of the resolved pin.
  await page.locator(`.pin[data-thread="${second}"]`).click();
  await page.locator('.card.thread').getByRole('button', { name: 'Reopen' }).click();
  await expect(page.locator(`.pin[data-thread="${second}"]`)).toHaveAttribute('data-state', 'open');

  await page.keyboard.press('Escape');
  await panel.locator('button[aria-label="Close panel"]').click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator('.panel-button')).toBeFocused();
});

test.describe('orphaned threads', () => {
  test('with auto-close off: orphan is listed, re-anchored by selecting new text', async ({
    page,
    request,
    baseURL,
  }) => {
    await resetServer(request, { autoclose: false });
    const id = await createThread(request, baseURL!, 'a sentence that was deleted from the page', 'Lost one');
    await openPage(page, '/', 'on');
    await expect(page.locator('.badge')).toHaveText('1');
    await expect(page.locator('.pin')).toHaveCount(0);
    await page.locator('.panel-button').click();
    const orphan = page.locator(`.orphan[data-thread="${id}"]`);
    await expect(orphan).toContainText('a sentence that was deleted from the page');
    await page.waitForTimeout(2500); // longer than the auto-close delay
    await expect(orphan).toHaveAttribute('data-state', 'open');

    await orphan.getByRole('button', { name: 'Re-anchor' }).click();
    await expect(page.locator('.panel .notice')).toContainText('Select the new text');
    await selectText(page, '#p4', 'the square is empty');
    const bubble = page.locator('.bubble');
    await expect(bubble).toHaveText('Attach here');
    await bubble.click();
    await expect(page.locator(`.pin[data-thread="${id}"]`)).toHaveCount(1);
    await expect(page.locator('.orphan')).toHaveCount(0);
    const res = await request.get(`/api/jamnotate/threads/${id}`);
    expect(((await res.json()) as { thread: { anchor: { exact: string } } }).thread.anchor.exact).toBe(
      'the square is empty',
    );
  });

  test('orphan can be resolved from the panel', async ({ page, request, baseURL }) => {
    await resetServer(request);
    await createThread(request, baseURL!, 'text that no longer exists anywhere');
    await openPage(page, '/', 'on');
    await page.locator('.panel-button').click();
    await page.locator('.orphan').getByRole('button', { name: 'Resolve' }).click();
    await expect(page.locator('.orphan')).toHaveCount(0);
    await expect(page.locator('.badge')).toBeHidden();
  });

  test('with auto-close on: orphan is closed automatically, even with comment mode off', async ({
    page,
    request,
    baseURL,
  }) => {
    await resetServer(request, { autoclose: true });
    const id = await createThread(request, baseURL!, 'another sentence that vanished from the page');
    await page.addInitScript(() => {
      (window as unknown as { JAMNOTATE_CONFIG: unknown }).JAMNOTATE_CONFIG = { autocloseOrphaned: true };
    });
    await openPage(page, '/', 'off');
    await expect
      .poll(async () => {
        const r = await request.get(`/api/jamnotate/threads/${id}`);
        return ((await r.json()) as { thread: { state: string; resolvedReason?: string } }).thread;
      })
      .toMatchObject({ state: 'resolved', resolvedReason: 'orphaned' });
    await expect(page.locator('.badge')).toBeHidden();
    await page.locator('.fab.toggle').click();
    await page.locator('.panel-button').click();
    await expect(page.locator('.orphan')).toHaveCount(0);
    await page.getByLabel('Show resolved').check();
    await expect(page.locator(`.orphan[data-thread="${id}"]`)).toContainText('Closed automatically');
  });
});
