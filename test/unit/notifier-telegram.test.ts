import { describe, expect, it } from 'vitest';
import { buildNotification } from '../../notifiers';
import { escapeTelegramHtml, telegramFromEnv } from '../../notifiers/telegram';
import { NotifyError } from '../../notifiers/types';
import { mockHttp } from '../support/mock-http';
import { event } from '../support/events';

const TOKEN = '123456789:AAFakeTokenForTestsOnly_abcdefghij';
const env = { JAMNOTATE_TELEGRAM_BOT_TOKEN: TOKEN, JAMNOTATE_TELEGRAM_CHAT_ID: '-100123' };

describe('telegram adapter', () => {
  it('is disabled without env vars and rejects half or invalid configuration', () => {
    expect(telegramFromEnv({})).toBeNull();
    expect(() => telegramFromEnv({ JAMNOTATE_TELEGRAM_CHAT_ID: '1' })).toThrow(/both/);
    expect(() => telegramFromEnv({ ...env, JAMNOTATE_TELEGRAM_BOT_TOKEN: '1/../../x' })).toThrow(/invalid/);
    expect(() => telegramFromEnv({ ...env, JAMNOTATE_TELEGRAM_CHAT_ID: 'x y' })).toThrow(/invalid/);
  });

  it('sends one sendMessage call with escaped HTML', async () => {
    const http = mockHttp();
    const e = event();
    e.actor = { name: '<script>&co' };
    const n = buildNotification(e, { locale: 'en', notifyExcerpt: false });
    await telegramFromEnv(env)!.send(n, http.fetch);
    expect(http.calls).toHaveLength(1);
    const call = http.calls[0]!;
    expect(call.url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    const body = JSON.parse(call.body) as { chat_id: string; text: string; parse_mode: string };
    expect(body.chat_id).toBe('-100123');
    expect(body.parse_mode).toBe('HTML');
    expect(body.text).toContain('&lt;script&gt;&amp;co');
    expect(body.text).not.toContain('<script>');
    expect(body.text).toContain('href="https://github.com/acme/comments/issues/7"');
  });

  it('omits the page quote unless JAMNOTATE_NOTIFY_EXCERPT is on', async () => {
    const off = mockHttp();
    await telegramFromEnv(env)!.send(
      buildNotification(event(), { locale: 'en', notifyExcerpt: false }),
      off.fetch,
    );
    expect(off.calls[0]!.body).not.toContain('quiet harbour');
    const on = mockHttp();
    await telegramFromEnv(env)!.send(
      buildNotification(event(), { locale: 'en', notifyExcerpt: true }),
      on.fetch,
    );
    expect(on.calls[0]!.body).toContain('quiet harbour');
  });

  it('escapes &, < and >', () => {
    expect(escapeTelegramHtml('a < b & c > d')).toBe('a &lt; b &amp; c &gt; d');
  });

  it('fails with a NotifyError that never contains the token', async () => {
    const http = mockHttp(401);
    const n = buildNotification(event(), { locale: 'en', notifyExcerpt: false });
    const err = await telegramFromEnv(env)!
      .send(n, http.fetch)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NotifyError);
    expect((err as NotifyError).status).toBe(401);
    expect(String((err as Error).message)).not.toContain(TOKEN);
    expect(String((err as Error).message)).not.toContain('secret upstream');
  });
});
