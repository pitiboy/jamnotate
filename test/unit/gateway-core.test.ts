import { describe, expect, it } from 'vitest';
import { createGatewayFromEnv } from '../../gateway/core/gateway';
import { GitHubClient, parseNextLink } from '../../gateway/core/github';
import { MockGitHub } from '../support/mock-github';
import { harness, sampleThread, USER } from '../support/gateway';

async function body<T = Record<string, unknown>>(res: Response): Promise<T> {
  return (await res.json()) as T;
}

describe('gateway core: threads', () => {
  it('creates a thread as a labelled issue and lists it for the page', async () => {
    const h = harness();
    const created = await h.call('POST', '/threads', sampleThread);
    expect(created.status).toBe(201);
    const { thread } = await body<{ thread: { id: number; author: unknown; state: string } }>(created);
    expect(thread.author).toEqual({ name: 'Ada Example' });
    expect(thread.state).toBe('open');

    const issue = h.gh.issues[0]!;
    expect(issue.title).toBe('“the ferry leaves at seven” – /guide/intro');
    expect(issue.labels.map((l) => (typeof l === 'string' ? l : l.name))).toEqual([
      'jamnotate',
      'jamnotate:page:guide-intro',
    ]);
    expect(issue.body).toContain('ada@example.test'); // stored in the private repo

    const listed = await body<{ threads: unknown[] }>(await h.call('GET', '/threads?page=%2Fguide%2Fintro'));
    expect(listed.threads).toHaveLength(1);
    expect(JSON.stringify(listed)).not.toContain('ada@example.test'); // never sent to the browser
    expect((await body<{ threads: unknown[] }>(await h.call('GET', '/threads?page=/other'))).threads).toEqual(
      [],
    );
    expect(h.events.map((e) => e.type)).toEqual(['thread.created']);
  });

  it('lists a page with one label-filtered call and uses ETags', async () => {
    const h = harness();
    await h.call('POST', '/threads', sampleThread);
    h.gh.requests = [];
    await h.call('GET', '/threads?page=/guide/intro');
    await h.call('GET', '/threads?page=/guide/intro');
    const lists = h.gh.requests.filter((r) => r.path.endsWith('/issues'));
    expect(lists).toHaveLength(2);
    expect(lists[0]!.query.labels).toBe('jamnotate,jamnotate:page:guide-intro');
    expect(lists[0]!.query.state).toBe('all');
    expect(lists[1]!.headers['if-none-match']).toMatch(/^W\//);
  });

  it('follows pagination', async () => {
    const gh = new MockGitHub({ perPageMax: 2 });
    for (let i = 0; i < 5; i++) gh.addIssue({ title: `t${i}`, labels: [{ name: 'a' }] });
    const client = new GitHubClient({ token: gh.token, owner: 'acme', repo: 'comments', fetch: gh.fetch });
    expect(await client.listIssues(['a'])).toHaveLength(5);
    expect(gh.requests.filter((r) => r.path.endsWith('/issues'))).toHaveLength(3);
  });

  it('skips pull requests and lists hand-made issues as orphans', async () => {
    const h = harness();
    const labels = [{ name: 'jamnotate' }, { name: 'jamnotate:page:guide-intro' }];
    h.gh.addIssue({ title: 'hand made', body: 'no block here', labels });
    h.gh.addIssue({ title: 'pr', labels, pull_request: {} });
    const { threads } = await body<{ threads: { anchor: unknown; body: string }[] }>(
      await h.call('GET', '/threads?page=/guide/intro'),
    );
    expect(threads).toHaveLength(1);
    expect(threads[0]).toMatchObject({ anchor: null, body: 'no block here' });
  });

  it('filters out other pages that share a page label', async () => {
    const h = harness();
    await h.call('POST', '/threads', sampleThread);
    // Same label, different page in the block (e.g. a slug collision).
    await h.call('POST', '/threads', { ...sampleThread, page: '/guide-intro' });
    const { threads } = await body<{ threads: unknown[] }>(await h.call('GET', '/threads?page=/guide/intro'));
    expect(threads).toHaveLength(1);
  });

  it('replies, fetches replies, resolves and reopens', async () => {
    const h = harness();
    await h.call('POST', '/threads', sampleThread);
    const r = await h.call('POST', '/threads/1/replies', { body: 'Yes, eight.' });
    expect(r.status).toBe(201);
    h.gh.addComment(1, 'A comment written on GitHub.', 'octo');

    const { thread } = await body<{ thread: { replies: { body: string; author: { name: string } }[] } }>(
      await h.call('GET', '/threads/1'),
    );
    expect(thread.replies.map((x) => [x.author.name, x.body])).toEqual([
      ['Ada Example', 'Yes, eight.'],
      ['octo', 'A comment written on GitHub.'],
    ]);

    const resolved = await body<{ thread: { state: string; resolvedReason: string } }>(
      await h.call('POST', '/threads/1/resolve'),
    );
    expect(resolved.thread).toMatchObject({ state: 'resolved', resolvedReason: 'completed' });
    expect(h.gh.issues[0]!.state_reason).toBe('completed');

    const reopened = await body<{ thread: { state: string } }>(await h.call('POST', '/threads/1/reopen'));
    expect(reopened.thread.state).toBe('open');
    expect(h.events.map((e) => e.type)).toEqual(['thread.created', 'reply.created', 'thread.resolved']);
  });

  it('refuses orphan auto-close unless enabled, and closes as not_planned when enabled', async () => {
    const off = harness();
    await off.call('POST', '/threads', sampleThread);
    expect((await off.call('POST', '/threads/1/resolve', { reason: 'orphaned' })).status).toBe(403);

    const on = harness({ autocloseOrphaned: true });
    await on.call('POST', '/threads', sampleThread);
    const res = await body<{ thread: { resolvedReason: string } }>(
      await on.call('POST', '/threads/1/resolve', { reason: 'orphaned' }),
    );
    expect(res.thread.resolvedReason).toBe('orphaned');
    expect(on.gh.issues[0]!.state_reason).toBe('not_planned');
    // The system comment is not shown as a reply.
    const { thread } = await body<{ thread: { replies: unknown[] } }>(await on.call('GET', '/threads/1'));
    expect(thread.replies).toEqual([]);
  });

  it('re-anchors a thread and reopens it when it was auto-closed', async () => {
    const h = harness({ autocloseOrphaned: true });
    await h.call('POST', '/threads', sampleThread);
    await h.call('POST', '/threads/1/resolve', { reason: 'orphaned' });
    const anchor = { exact: 'the boat leaves at eight', prefix: '', suffix: '' };
    const res = await body<{ thread: { anchor: unknown; state: string; body: string } }>(
      await h.call('POST', '/threads/1/anchor', { anchor }),
    );
    expect(res.thread).toMatchObject({ anchor, state: 'open', body: 'Should this say eight?' });
  });

  it('never touches issues without the jamnotate label', async () => {
    const h = harness();
    h.gh.addIssue({ title: 'unrelated', body: 'x', labels: [{ name: 'bug' }] });
    expect((await h.call('GET', '/threads/1')).status).toBe(404);
    expect((await h.call('POST', '/threads/1/resolve')).status).toBe(404);
    expect((await h.call('POST', '/threads/1/replies', { body: 'x' })).status).toBe(404);
    expect(h.gh.issues[0]!.state).toBe('open');
    expect(h.gh.requests.filter((r) => r.method !== 'GET')).toEqual([]);
  });

  it('returns the user from /me without e-mail', async () => {
    const h = harness();
    expect(await body(await h.call('GET', '/me'))).toEqual({ user: { name: USER.name } });
  });
});

describe('gateway core: review follow-ups', () => {
  it('keeps replies that contain the system marker or comment openers', async () => {
    const h = harness();
    await h.call('POST', '/threads', sampleThread);
    const text = '<!-- jamnotate:system --> sneaky <!-- hide';
    const res = await h.call('POST', '/threads/1/replies', { body: text });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { reply: { body: string } }).reply.body).toBe(text);
    const raw = h.gh.comments.get(1)![0]!.body!;
    expect(raw.split('<!--').length - 1).toBe(2); // footer marker + reply block only
    const { thread } = await body<{ thread: { replies: { body: string }[] } }>(
      await h.call('GET', '/threads/1'),
    );
    expect(thread.replies.map((r) => r.body)).toEqual([text]);
  });

  it('never returns e-mail addresses from thread endpoints', async () => {
    const h = harness();
    await h.call('POST', '/threads', sampleThread);
    await h.call('POST', '/threads/1/replies', { body: 'x' });
    for (const path of ['/threads?page=/guide/intro', '/threads/1']) {
      expect(await (await h.call('GET', path)).text()).not.toContain('ada@example.test');
    }
  });

  it('does not follow pagination links into another repository', async () => {
    const gh = new MockGitHub({ perPageMax: 1 });
    gh.addIssue({ title: 'a', labels: [{ name: 'x' }] });
    gh.addIssue({ title: 'b', labels: [{ name: 'x' }] });
    const evil = (async (input: string, init?: RequestInit) => {
      const res = await gh.fetch(input, init);
      if (!res.headers.get('link')) return res;
      const headers = new Headers(res.headers);
      headers.set('link', '<https://api.github.com/repos/acme/comments-other/issues?page=2>; rel="next"');
      return new Response(await res.text(), { status: res.status, headers });
    }) as typeof gh.fetch;
    const client = new GitHubClient({ token: gh.token, owner: 'acme', repo: 'comments', fetch: evil });
    expect(await client.listIssues(['x'])).toHaveLength(1);
    expect(gh.requests).toHaveLength(1);
  });

  it('treats redirects as not found and never follows them', async () => {
    const h = harness();
    await h.call('POST', '/threads', sampleThread);
    h.gh.failNext(301, { location: 'https://api.github.com/repos/other/repo/issues/1' });
    expect((await h.call('GET', '/threads/1')).status).toBe(404);
    expect(h.gh.requests.every((r) => !r.path.startsWith('/repos/other'))).toBe(true);
  });

  it('does not cache a label after a non-duplicate validation error', async () => {
    const gh = new MockGitHub();
    const client = new GitHubClient({ token: gh.token, owner: 'acme', repo: 'comments', fetch: gh.fetch });
    gh.failNext(422);
    await expect(client.ensureLabel('x', '000000', 'd')).rejects.toMatchObject({ code: 'bad_request' });
    await client.ensureLabel('x', '000000', 'd');
    await client.ensureLabel('x', '000000', 'd');
    expect(gh.labels.has('x')).toBe(true);
    expect(gh.requests.filter((r) => r.path.endsWith('/labels'))).toHaveLength(2);
  });
});

describe('gateway core: errors', () => {
  it('maps upstream failures to stable codes without leaking details', async () => {
    const h = harness();
    await h.call('POST', '/threads', sampleThread);
    h.gh.failNext(500);
    const res = await h.call('GET', '/threads/1');
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ error: { code: 'upstream_error', message: 'Storage unavailable' } });
    expect(text).not.toContain('upstream-secret-detail');
    expect(text).not.toContain('test-token-not-real');
  });

  it('maps GitHub rate limits to 429 with Retry-After', async () => {
    const h = harness();
    h.gh.failNext(403, { 'x-ratelimit-remaining': '0', 'retry-after': '30' });
    const res = await h.call('GET', '/threads?page=/a');
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('30');
  });

  it('maps a rejected token to not_configured', async () => {
    const h = harness({ githubToken: 'wrong-token' });
    const res = await h.call('GET', '/threads?page=/a');
    expect(res.status).toBe(500);
    expect((await body<{ error: { code: string } }>(res)).error.code).toBe('not_configured');
  });

  it('rejects unauthenticated requests', async () => {
    const h = harness();
    h.setUser(null);
    const res = await h.call('GET', '/me');
    expect(res.status).toBe(401);
    expect(h.gh.requests).toEqual([]);
  });

  it('answers 404 and 405 for unknown routes and methods', async () => {
    const h = harness();
    expect((await h.call('GET', '/nope')).status).toBe(404);
    expect((await h.call('DELETE', '/threads/1')).status).toBe(405);
    expect((await h.call('GET', '/threads/abc')).status).toBe(400);
  });

  it('never includes the token in any response', async () => {
    const h = harness();
    const responses = [
      await h.call('POST', '/threads', sampleThread),
      await h.call('GET', '/threads?page=/guide/intro'),
      await h.call('GET', '/threads/1'),
      await h.call('POST', '/threads/1/replies', { body: 'x' }),
      await h.call('GET', '/me'),
      await h.call('GET', '/threads/99'),
    ];
    for (const r of responses) {
      expect(await r.text()).not.toContain('test-token-not-real');
      expect(r.headers.get('cache-control')).toBe('no-store');
    }
    expect(JSON.stringify(h.logs)).not.toContain('test-token-not-real');
  });

  it('isolates notification failures from the request', async () => {
    const h = harness({}, () => {
      throw new Error('notifier down');
    });
    const res = await h.call('POST', '/threads', sampleThread);
    expect(res.status).toBe(201);
    await new Promise((r) => setTimeout(r, 0));
    expect(h.logs.some((l) => l.msg === 'notification failed')).toBe(true);
  });

  it('fails closed with not_configured on invalid env', async () => {
    const logs: string[] = [];
    const gw = createGatewayFromEnv(
      { JAMNOTATE_REPO: 'acme/comments' },
      {
        identity: { verify: async () => USER },
        log: { info: () => {}, warn: () => {}, error: (m, f) => logs.push(`${m} ${JSON.stringify(f)}`) },
      },
    );
    const res = await gw.handle(new Request('https://site.example/api/jamnotate/me'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: { code: 'not_configured', message: 'Service not configured' },
    });
    expect(logs[0]).toContain('JAMNOTATE_GITHUB_TOKEN: missing');
  });
});

describe('parseNextLink', () => {
  it('reads rel=next', () => {
    expect(parseNextLink('<https://x/2>; rel="next", <https://x/9>; rel="last"')).toBe('https://x/2');
    expect(parseNextLink('<https://x/9>; rel="last"')).toBeNull();
    expect(parseNextLink(null)).toBeNull();
  });
});
