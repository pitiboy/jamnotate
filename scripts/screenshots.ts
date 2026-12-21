/**
 * Documentation screenshots from the offline demo (made-up text, mock gateway).
 *
 *   npm run build && npm run screenshots      # starts the demo server itself, writes docs/images/*.png
 */
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium, type Page } from '@playwright/test';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = resolve(ROOT, 'docs/images');
const PORT = 4179;
const BASE = `http://127.0.0.1:${PORT}`;

async function waitForServer(): Promise<void> {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(BASE)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('demo server did not start');
}

async function open(page: Page, path: string, theme: 'light' | 'dark' = 'light'): Promise<void> {
  await fetch(`${BASE}/__reset?seed=1&autoclose=0`, { method: 'POST' });
  await page.emulateMedia({ colorScheme: theme });
  await page.addInitScript(() => localStorage.setItem('jamnotate:mode', 'on'));
  await page.goto(`${BASE}${path}`);
  await page.locator('.pin').first().waitFor();
}

async function select(page: Page, needle: string): Promise<void> {
  await page.evaluate((text) => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n as Text;
      const i = t.data.indexOf(text);
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(t, i);
      r.setEnd(t, i + text.length);
      window.getSelection()!.removeAllRanges();
      window.getSelection()!.addRange(r);
      document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      return;
    }
    throw new Error(`text not found: ${text}`);
  }, needle);
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  const server = spawn('npx', ['tsx', 'demo/server.ts'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
  });
  try {
    await waitForServer();
    const browser = await chromium.launch();
    const context = await browser.newContext({
      viewport: { width: 1000, height: 640 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();

    // 1. An open thread with its highlight and pin.
    await open(page, '/');
    await page.locator('.pin').first().click();
    await page.locator('.card.thread').waitFor();
    await page.screenshot({ path: resolve(OUT, 'thread.png') });

    // 2. Selecting text and writing a new comment.
    await open(page, '/');
    await select(page, 'The bell rings twice at noon');
    await page.locator('.bubble').click();
    await page.locator('.card textarea').fill('Is it **twice** every day, or only on Sundays?');
    await page.screenshot({ path: resolve(OUT, 'composer.png') });

    // 3. The thread list panel.
    await open(page, '/');
    await page.locator('.panel-button').click();
    await page.locator('.panel .item').first().waitFor();
    await page.screenshot({ path: resolve(OUT, 'panel.png') });

    // 4. Dark theme on a dark host page (the host's `data-theme` hook).
    await open(page, '/', 'dark');
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.addStyleTag({
      content:
        'html, body { background: #0d1117 !important; color: #e6edf3 !important; } a { color: #79c0ff !important; }',
    });
    await page.locator('.pin').first().click();
    await page.locator('.card.thread').waitFor();
    await page.screenshot({ path: resolve(OUT, 'dark.png') });

    await browser.close();
    console.log(`screenshots written to ${OUT}`);
  } finally {
    server.kill();
  }
}

main().catch((e: unknown) => {
  console.error(e);
  process.exit(1);
});
