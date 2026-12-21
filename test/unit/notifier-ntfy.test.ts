import { describe, expect, it } from 'vitest';
import { buildNotification } from '../../notifiers';
import { ntfyFromEnv } from '../../notifiers/ntfy';
import { NotifyError } from '../../notifiers/types';
import { event } from '../support/events';
import { mockHttp } from '../support/mock-http';

describe('ntfy adapter', () => {
  it('is enabled by the topic and validates it', () => {
    expect(ntfyFromEnv({})).toBeNull();
    expect(ntfyFromEnv({ JAMNOTATE_NTFY_TOPIC: 'site-comments-7f3a' })?.name).toBe('ntfy');
    expect(() => ntfyFromEnv({ JAMNOTATE_NTFY_TOPIC: '../admin' })).toThrow(/JAMNOTATE_NTFY_TOPIC/);
  });

  it('publishes one JSON message with title, priority and click URL to ntfy.sh by default', async () => {
    const http = mockHttp();
    const n = buildNotification(event(), {
      locale: 'hu',
      notifyExcerpt: false,
      siteUrl: 'https://docs.example.org',
    });
    await ntfyFromEnv({ JAMNOTATE_NTFY_TOPIC: 'site-comments-7f3a' })!.send(n, http.fetch);
    expect(http.calls).toHaveLength(1);
    const c = http.calls[0]!;
    expect(c.url).toBe('https://ntfy.sh/');
    expect(c.method).toBe('POST');
    expect(c.headers.authorization).toBeUndefined();
    expect(JSON.parse(c.body)).toMatchObject({
      topic: 'site-comments-7f3a',
      title: 'Új komment: Ada · /guide/intro',
      priority: 3,
      click: 'https://docs.example.org/guide/intro#jamnotate-7',
    });
  });

  it('omits the page quote unless JAMNOTATE_NOTIFY_EXCERPT is on', async () => {
    const http = mockHttp();
    await ntfyFromEnv({ JAMNOTATE_NTFY_TOPIC: 't1' })!.send(
      buildNotification(event(), { locale: 'en', notifyExcerpt: false }),
      http.fetch,
    );
    expect(http.calls[0]!.body).not.toContain('quiet harbour');
  });

  it('uses a self-hosted URL and the access token', async () => {
    const http = mockHttp();
    const a = ntfyFromEnv({
      JAMNOTATE_NTFY_TOPIC: 't1',
      JAMNOTATE_NTFY_URL: 'https://ntfy.example.org/',
      JAMNOTATE_NTFY_TOKEN: 'tk_fake_token',
    })!;
    await a.send(
      buildNotification(event({ type: 'thread.resolved' }), { locale: 'en', notifyExcerpt: false }),
      http.fetch,
    );
    expect(http.calls[0]!.url).toBe('https://ntfy.example.org/');
    expect(http.calls[0]!.headers.authorization).toBe('Bearer tk_fake_token');
    expect(JSON.parse(http.calls[0]!.body).priority).toBe(2);
  });

  it('reports HTTP errors without the token', async () => {
    const http = mockHttp(403);
    const a = ntfyFromEnv({ JAMNOTATE_NTFY_TOPIC: 't1', JAMNOTATE_NTFY_TOKEN: 'tk_fake_token' })!;
    const err = await a
      .send(buildNotification(event(), { locale: 'en', notifyExcerpt: false }), http.fetch)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NotifyError);
    expect(String(err)).not.toContain('tk_fake_token');
  });
});
