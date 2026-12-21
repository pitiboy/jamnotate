import { expect, test, type Page } from '@playwright/test';
import { createThread, openPage, resetServer, selectText } from './support/helpers';

/** All user-visible text and accessible labels inside the shadow root. */
async function uiStrings(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root = document.querySelector('jamnotate-root')!.shadowRoot!;
    const out: string[] = [];
    const walk = (n: Node): void => {
      if (n.nodeType === Node.TEXT_NODE && n.parentElement?.tagName !== 'STYLE') {
        const t = n.textContent!.trim();
        if (t) out.push(t);
      }
      if (n instanceof Element) {
        for (const a of ['aria-label', 'title', 'placeholder']) {
          const v = n.getAttribute(a);
          if (v) out.push(v);
        }
      }
      n.childNodes.forEach(walk);
    };
    walk(root);
    return out;
  });
}

const ENGLISH_ONLY = [
  'Comment mode',
  'Turn comment mode',
  'Comments panel',
  'Show resolved',
  'Reply',
  'Resolve',
  'Close',
  'Cancel',
  'Send',
  'open thread',
  'Orphaned',
  'Re-anchor',
  'Write',
  'ago',
];

test('Hungarian is the default and no English label appears', async ({ page, request, baseURL }) => {
  await resetServer(request);
  await createThread(request, baseURL!, 'balkezes ollót', 'Tényleg csak balkezes?', '/hu');
  await createThread(request, baseURL!, 'ez a mondat már nincs az oldalon', 'Elárvult', '/hu');
  await openPage(page, '/hu', 'on');
  await expect(page.locator('.fab.toggle')).toHaveAttribute('aria-label', 'Kommentmód, 2 nyitott szál');
  await page.locator('.panel-button').click();
  await expect(page.locator('.panel h2')).toHaveText('Kommentek ezen az oldalon');
  await expect(page.locator('.orphan')).toContainText('Újracsatolás');
  await page.locator('.panel .item').first().click(); // the panel covers the pin on narrow viewports
  await expect(page.locator('.card.thread')).toContainText('Lezárás');
  const strings = (await uiStrings(page)).join(' \n ');
  for (const en of ENGLISH_ONLY) expect(strings, `English text "${en}" in hu UI`).not.toContain(en);
  expect(strings).toContain('„balkezes ollót”');
  expect(strings).toMatch(/ezelőtt|most|2026\. jan\./); // relative time or a Hungarian date

  await page.keyboard.press('Escape');
  await page.locator('.panel button[aria-label="Panel bezárása"]').click();
  await selectText(page, '#p4', 'kétszer szól a harang');
  await expect(page.locator('.bubble')).toHaveText('Komment');
  await page.locator('.bubble').click();
  await expect(page.locator('.composer textarea')).toHaveAttribute('placeholder', 'Írd ide a megjegyzésed…');
  const all = (await uiStrings(page)).join(' \n ');
  for (const en of ENGLISH_ONLY) expect(all, `English text "${en}" in hu UI`).not.toContain(en);
});

test('English locale via data-locale', async ({ page, request }) => {
  await resetServer(request, { seed: true });
  await openPage(page, '/', 'on');
  await expect(page.locator('.fab.toggle')).toHaveAttribute('aria-label', 'Comment mode, 1 open thread');
  await page.locator('.pin').click();
  await expect(page.locator('.card.thread .quote')).toHaveText('“counts the gulls on the pier”');
});
