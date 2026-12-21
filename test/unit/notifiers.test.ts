import { describe, expect, it, vi } from 'vitest';
import type { Logger } from '../../gateway/core/gateway';
import { buildNotification, createNotifier, enabledAdapters, type AdapterFactory } from '../../notifiers';
import { NotifyError, type Notification } from '../../notifiers/types';
import { event } from '../support/events';

const logger = (): Logger & { lines: unknown[] } => {
  const lines: unknown[] = [];
  return {
    lines,
    info: (m, f) => lines.push(['info', m, f]),
    warn: (m, f) => lines.push(['warn', m, f]),
    error: (m, f) => lines.push(['error', m, f]),
  };
};

describe('buildNotification', () => {
  it('contains link, page, author and a short excerpt, but no quote by default', () => {
    const n = buildNotification(event(), { locale: 'en', notifyExcerpt: false });
    expect(n.title).toBe('New comment by Ada on /guide/intro');
    expect(n.excerpt.length).toBeLessThanOrEqual(140);
    expect(n.excerpt.endsWith('…')).toBe(true);
    expect(n.quote).toBeUndefined();
    expect(n.link).toBe('https://github.com/acme/comments/issues/7');
    expect(JSON.stringify(n)).not.toContain('ada@example.test');
    expect(JSON.stringify(n)).not.toContain('rain or shine');
  });

  it('adds a short quote only with JAMNOTATE_NOTIFY_EXCERPT and a page link with JAMNOTATE_SITE_URL', () => {
    const n = buildNotification(event(), {
      locale: 'hu',
      notifyExcerpt: true,
      siteUrl: 'https://docs.example.org',
    });
    expect(n.title).toBe('Új komment: Ada · /guide/intro');
    expect(n.quote!.length).toBeLessThanOrEqual(100);
    expect(n.pageUrl).toBe('https://docs.example.org/guide/intro#jamnotate-7');
    expect(n.link).toBe(n.pageUrl);
  });

  it('uses the reply text for replies and no excerpt for resolves', () => {
    const reply = { id: 1, body: 'Short reply', author: { name: 'Bo' }, createdAt: '' };
    expect(
      buildNotification(event({ type: 'reply.created', reply }), { locale: 'en', notifyExcerpt: false })
        .excerpt,
    ).toBe('Short reply');
    expect(
      buildNotification(event({ type: 'thread.resolved' }), { locale: 'en', notifyExcerpt: false }).excerpt,
    ).toBe('');
  });
});

describe('createNotifier', () => {
  const fake = (
    name: string,
    envVar: string,
    send: (n: Notification) => Promise<void>,
  ): readonly [string, AdapterFactory] =>
    [name, (env) => (env[envVar] ? { name, send: (n) => send(n) } : null)] as const;

  it('is disabled when no adapter has its env vars', () => {
    const factories = [fake('a', 'A_ON', async () => {})];
    expect(createNotifier({}, { log: logger(), factories })).toBeUndefined();
    expect(enabledAdapters({ A_ON: '1' }, logger(), factories)).toHaveLength(1);
  });

  it('isolates failures: one adapter failing does not stop the others and nothing throws', async () => {
    const ok = vi.fn(async () => {});
    const log = logger();
    const notify = createNotifier(
      { A_ON: '1', B_ON: '1' },
      {
        log,
        factories: [
          fake('broken', 'A_ON', async () => {
            throw new NotifyError('broken', 500);
          }),
          fake('ok', 'B_ON', ok),
        ],
      },
    )!;
    await expect(notify(event())).resolves.toBeUndefined();
    expect(ok).toHaveBeenCalledOnce();
    expect(log.lines).toEqual([
      ['warn', 'notification failed', { adapter: 'broken', status: 500, event: 'thread.created', thread: 7 }],
    ]);
  });

  it('times out slow adapters', async () => {
    const log = logger();
    const notify = createNotifier(
      { A_ON: '1' },
      { log, timeoutMs: 20, factories: [fake('slow', 'A_ON', () => new Promise(() => {}))] },
    )!;
    await notify(event());
    expect(log.lines[0]).toEqual([
      'warn',
      'notification failed',
      expect.objectContaining({ adapter: 'slow' }),
    ]);
  });

  it('logs and disables adapters with invalid configuration', () => {
    const log = logger();
    const bad: readonly [string, AdapterFactory] = [
      'bad',
      () => {
        throw new Error('JAMNOTATE_X: invalid');
      },
    ];
    expect(enabledAdapters({}, log, [bad])).toEqual([]);
    expect(log.lines[0]).toEqual([
      'error',
      'notifier disabled: invalid configuration',
      { adapter: 'bad', detail: 'JAMNOTATE_X: invalid' },
    ]);
  });
});

describe('gateway integration', () => {
  it('a failing notifier never fails the request', async () => {
    const { harness, sampleThread } = await import('../support/gateway');
    const h = harness({}, () => {
      throw new Error('down');
    });
    expect((await h.call('POST', '/threads', sampleThread)).status).toBe(201);
  });
});

describe('review follow-ups', () => {
  it('an invalid notification setting disables notifications but the gateway keeps working', async () => {
    const { createPagesHandler } = await import('../../gateway/cloudflare/index');
    const { MockGitHub } = await import('../support/mock-github');
    const gh = new MockGitHub();
    const log = logger();
    const handler = createPagesHandler({
      fetch: gh.fetch,
      log,
      access: {
        jwks: async () => {
          throw new Error('unused');
        },
      },
    });
    const env = {
      JAMNOTATE_REPO: 'acme/comments',
      JAMNOTATE_GITHUB_TOKEN: gh.token,
      JAMNOTATE_ACCESS_TEAM_DOMAIN: 'https://acme.cloudflareaccess.com',
      JAMNOTATE_ACCESS_AUD: 'aud',
      JAMNOTATE_LOCALE: 'xx',
      JAMNOTATE_NTFY_TOPIC: 'topic-1',
    };
    const res = await handler({
      request: new Request('https://site.example/api/jamnotate/me'),
      env,
      waitUntil: () => {},
    });
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.status).toBe(401); // Access check still runs normally
    expect(log.lines).toContainEqual([
      'error',
      'notifier disabled: invalid configuration',
      { detail: 'JAMNOTATE_LOCALE: expected one of hu, en' },
    ]);
  });

  it('notifier with an invalid locale returns undefined instead of throwing', () => {
    const log = logger();
    const factories = [['a', () => ({ name: 'a', send: async () => {} })] as const];
    expect(createNotifier({ JAMNOTATE_LOCALE: 'xx' }, { log, factories })).toBeUndefined();
  });

  it('shortens long pages and authors before adapters escape them', () => {
    const e = event();
    e.thread.page = `/${'a&'.repeat(2000)}`;
    e.actor = { name: 'x'.repeat(500) };
    const n = buildNotification(e, { locale: 'en', notifyExcerpt: false });
    expect(n.page.length).toBeLessThanOrEqual(200);
    expect(n.author.length).toBeLessThanOrEqual(80);
  });
});
