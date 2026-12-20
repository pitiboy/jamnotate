import { describe, expect, it } from 'vitest';
import { MemoryRateLimiter } from '../../gateway/core/hardening';
import { LIMITS } from '../../gateway/core/validation';
import { harness, ORIGIN, sampleThread } from '../support/gateway';

const code = async (res: Response): Promise<string> =>
  ((await res.json()) as { error: { code: string } }).error.code;

describe('origin checks (CSRF)', () => {
  it('rejects writes without an Origin', async () => {
    const h = harness();
    const res = await h.gateway.handle(
      new Request(`${ORIGIN}/api/jamnotate/threads`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(sampleThread),
      }),
    );
    expect(res.status).toBe(403);
    expect(h.gh.requests).toEqual([]);
  });

  it('rejects writes from a foreign Origin', async () => {
    const h = harness();
    const res = await h.call('POST', '/threads', sampleThread, { origin: 'https://evil.example' });
    expect(res.status).toBe(403);
    expect(await code(res)).toBe('forbidden');
    expect(h.gh.issues).toEqual([]);
  });

  it('rejects cross-site fetch metadata', async () => {
    const h = harness();
    const res = await h.call('POST', '/threads', sampleThread, { 'sec-fetch-site': 'cross-site' });
    expect(res.status).toBe(403);
  });

  it('rejects reads from a foreign or opaque Origin', async () => {
    const h = harness();
    expect((await h.call('GET', '/me', undefined, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await h.call('GET', '/me', undefined, { origin: 'null' })).status).toBe(403);
    expect((await h.call('GET', '/me')).status).toBe(200);
  });

  it('accepts configured extra origins', async () => {
    const h = harness({ allowedOrigins: ['https://preview.example'] });
    const res = await h.call('POST', '/threads', sampleThread, { origin: 'https://preview.example' });
    expect(res.status).toBe(201);
  });

  it('sends no CORS headers and refuses preflight', async () => {
    const h = harness();
    const res = await h.call('GET', '/me');
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect((await h.call('OPTIONS', '/threads')).status).toBe(405);
  });
});

describe('content type and size', () => {
  it('requires application/json for writes', async () => {
    const h = harness();
    const res = await h.call('POST', '/threads', JSON.stringify(sampleThread), {
      'content-type': 'text/plain',
    });
    expect(res.status).toBe(415);
    const form = await h.call('POST', '/threads', 'a=b', {
      'content-type': 'application/x-www-form-urlencoded',
    });
    expect(form.status).toBe(415);
  });

  it('refuses bodies over the byte limit', async () => {
    const h = harness();
    const big = JSON.stringify({ ...sampleThread, body: 'x'.repeat(LIMITS.bodyBytes) });
    const res = await h.call('POST', '/threads', big);
    expect(res.status).toBe(413);
    expect(h.gh.issues).toEqual([]);
  });

  it('refuses invalid JSON and non-UTF-8 bodies', async () => {
    const h = harness();
    expect((await h.call('POST', '/threads', '{nope')).status).toBe(400);
    const res = await h.gateway.handle(
      new Request(`${ORIGIN}/api/jamnotate/threads`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]),
      }),
    );
    expect(res.status).toBe(400);
  });
});

describe('schema validation', () => {
  const cases: [string, unknown][] = [
    ['missing page', { ...sampleThread, page: undefined }],
    ['relative page', { ...sampleThread, page: 'guide' }],
    ['page with query', { ...sampleThread, page: '/a?b=c' }],
    ['page too long', { ...sampleThread, page: `/${'a'.repeat(LIMITS.page)}` }],
    ['empty comment', { ...sampleThread, body: '   ' }],
    ['comment too long', { ...sampleThread, body: 'x'.repeat(LIMITS.comment + 1) }],
    ['comment not a string', { ...sampleThread, body: { html: '<b>' } }],
    ['anchor missing', { ...sampleThread, anchor: undefined }],
    ['anchor exact empty', { ...sampleThread, anchor: { exact: '' } }],
    ['anchor exact too long', { ...sampleThread, anchor: { exact: 'x'.repeat(LIMITS.exact + 1) } }],
    [
      'anchor prefix too long',
      { ...sampleThread, anchor: { exact: 'x', prefix: 'p'.repeat(LIMITS.context + 1) } },
    ],
    ['anchor headingId invalid', { ...sampleThread, anchor: { exact: 'x', headingId: 'a b<c' } }],
    ['variant invalid', { ...sampleThread, variant: '../x' }],
    ['array body', [sampleThread]],
  ];
  for (const [name, input] of cases) {
    it(`rejects ${name}`, async () => {
      const h = harness();
      const res = await h.call('POST', '/threads', input);
      expect(res.status).toBe(400);
      expect(await code(res)).toBe('bad_request');
      expect(h.gh.issues).toEqual([]);
    });
  }

  it('rejects an invalid resolve reason and ids', async () => {
    const h = harness();
    await h.call('POST', '/threads', sampleThread);
    expect((await h.call('POST', '/threads/1/resolve', { reason: 'spam' })).status).toBe(400);
    expect((await h.call('GET', '/threads/0')).status).toBe(400);
    expect((await h.call('GET', '/threads/1e3')).status).toBe(400);
    expect((await h.call('GET', '/threads/9999999999')).status).toBe(400);
  });

  it('drops unknown fields and strips control characters', async () => {
    const h = harness();
    await h.call('POST', '/threads', {
      ...sampleThread,
      body: 'ok\u0000\u0007 text',
      labels: ['admin'],
      state: 'closed',
    });
    const issue = h.gh.issues[0]!;
    expect(issue.labels.map((l) => (typeof l === 'string' ? l : l.name))).not.toContain('admin');
    expect(issue.body?.startsWith('ok text')).toBe(true);
  });
});

describe('rate limiting', () => {
  it('limits writes per user and answers 429 with Retry-After', async () => {
    const h = harness({ rateLimitPerMinute: 2 });
    expect((await h.call('POST', '/threads', sampleThread)).status).toBe(201);
    expect((await h.call('POST', '/threads', sampleThread)).status).toBe(201);
    const res = await h.call('POST', '/threads', sampleThread);
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(h.gh.issues).toHaveLength(2);
    // Another user is not affected.
    h.setUser({ name: 'Bo', email: 'bo@example.test' });
    expect((await h.call('POST', '/threads', sampleThread)).status).toBe(201);
  });

  it('evicts only expired windows when the map is large', () => {
    let t = 0;
    const l = new MemoryRateLimiter(() => t);
    l.take('active', 1);
    t = 61_000;
    for (let i = 0; i < 10_001; i++) l.take(`old${i}`, 5);
    l.take('active', 1); // new window for active (expired)
    t = 62_000;
    for (let i = 0; i < 10; i++) l.take(`new${i}`, 5);
    expect(l.take('active', 1)).toBeGreaterThan(0);
  });

  it('uses fixed one-minute windows', () => {
    let t = 0;
    const l = new MemoryRateLimiter(() => t);
    expect(l.take('a', 1)).toBe(0);
    expect(l.take('a', 1)).toBe(60);
    t = 59_500;
    expect(l.take('a', 1)).toBe(1);
    t = 60_000;
    expect(l.take('a', 1)).toBe(0);
  });
});

describe('responses and logs', () => {
  it('returns JSON only, with security headers, and never reflects input', async () => {
    const h = harness();
    const res = await h.call('GET', '/threads/%3Cscript%3E');
    const text = await res.text();
    expect(res.headers.get('content-type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(text).not.toContain('script');
  });

  it('writes one audit line per write, without comment text', async () => {
    const h = harness();
    await h.call('POST', '/threads', { ...sampleThread, body: 'secret-ish comment' });
    await h.call('POST', '/threads/1/replies', { body: 'another' });
    await h.call('POST', '/threads/1/resolve');
    await h.call('POST', '/threads/1/reopen');
    await h.call('POST', '/threads/1/anchor', { anchor: { exact: 'new text' } });
    await h.call('GET', '/threads?page=/guide/intro');
    const audit = h.logs.filter((l) => l.msg === 'audit').map((l) => l.fields);
    expect(audit).toEqual([
      { audit: true, user: 'ada@example.test', action: 'thread.create', thread: 1 },
      { audit: true, user: 'ada@example.test', action: 'reply.create', thread: 1 },
      { audit: true, user: 'ada@example.test', action: 'thread.resolve', thread: 1 },
      { audit: true, user: 'ada@example.test', action: 'thread.reopen', thread: 1 },
      { audit: true, user: 'ada@example.test', action: 'thread.reanchor', thread: 1 },
    ]);
    expect(JSON.stringify(h.logs)).not.toContain('secret-ish');
  });
});
