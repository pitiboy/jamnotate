/**
 * In-memory mock of the subset of the GitHub REST API that jamnotate uses. Used by the unit tests and by the
 * offline demo's mock gateway. Behaves like GitHub where it matters: token check, ETags and 304s, Link
 * pagination, label existence, issues vs. pull requests.
 */
import type { GitHubComment, GitHubIssue } from '../../gateway/core/github';

export interface MockGitHubOptions {
  token?: string;
  owner?: string;
  repo?: string;
  perPageMax?: number;
  login?: string;
}

export interface RecordedRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  body: unknown;
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(status === 204 || status === 304 ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });

function etagOf(value: unknown): string {
  const s = JSON.stringify(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return `W/"${(h >>> 0).toString(16)}"`;
}

export class MockGitHub {
  readonly token: string;
  readonly owner: string;
  readonly repo: string;
  readonly login: string;
  readonly perPageMax: number;
  issues: GitHubIssue[] = [];
  comments = new Map<number, GitHubComment[]>();
  labels = new Set<string>();
  requests: RecordedRequest[] = [];
  private nextId = 1000;
  private clock = Date.parse('2026-01-01T00:00:00Z');
  /** Queue of forced responses (status + headers) for fault injection. */
  private faults: { status: number; headers?: Record<string, string> }[] = [];

  constructor(opts: MockGitHubOptions = {}) {
    this.token = opts.token ?? 'test-token-not-real';
    this.owner = opts.owner ?? 'acme';
    this.repo = opts.repo ?? 'comments';
    this.login = opts.login ?? 'jamnotate-bot';
    this.perPageMax = opts.perPageMax ?? 100;
  }

  reset(): void {
    this.issues = [];
    this.comments.clear();
    this.labels.clear();
    this.requests = [];
    this.faults = [];
  }

  failNext(status: number, headers?: Record<string, string>): void {
    this.faults.push({ status, ...(headers ? { headers } : {}) });
  }

  private now(): string {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }

  /** Seed an issue directly (e.g. a hand-made issue or a pull request). */
  addIssue(partial: Partial<GitHubIssue> & { title: string }): GitHubIssue {
    const number = this.issues.length + 1;
    const ts = this.now();
    const issue: GitHubIssue = {
      number,
      body: null,
      state: 'open',
      state_reason: null,
      labels: [],
      user: { login: this.login },
      comments: 0,
      created_at: ts,
      updated_at: ts,
      html_url: `https://github.com/${this.owner}/${this.repo}/issues/${number}`,
      ...partial,
    };
    for (const l of issue.labels) this.labels.add(typeof l === 'string' ? l : (l.name ?? ''));
    this.issues.push(issue);
    return issue;
  }

  addComment(number: number, body: string, login = this.login): GitHubComment {
    const c: GitHubComment = { id: this.nextId++, body, user: { login }, created_at: this.now() };
    const list = this.comments.get(number) ?? [];
    list.push(c);
    this.comments.set(number, list);
    const issue = this.issues.find((i) => i.number === number);
    if (issue) issue.comments = list.length;
    return c;
  }

  readonly fetch = async (input: string, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input);
    const method = (init.method ?? 'GET').toUpperCase();
    const headers: Record<string, string> = {};
    new Headers(init.headers).forEach((v, k) => (headers[k] = v));
    const body = typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    this.requests.push({
      method,
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      headers,
      body,
    });
    if (url.origin !== 'https://api.github.com') return json(404, { message: 'Not Found' });
    if (headers.authorization !== `Bearer ${this.token}`) return json(401, { message: 'Bad credentials' });
    const fault = this.faults.shift();
    if (fault)
      return json(fault.status, { message: 'injected', token: 'upstream-secret-detail' }, fault.headers);

    const prefix = `/repos/${this.owner}/${this.repo}`;
    if (!url.pathname.startsWith(`${prefix}/`)) return json(404, { message: 'Not Found' });
    const parts = url.pathname.slice(prefix.length + 1).split('/');

    const conditional = (status: number, data: unknown, extra: Record<string, string> = {}): Response => {
      const etag = etagOf(data);
      if (headers['if-none-match'] === etag) return json(304, null, { etag });
      return json(status, data, { etag, ...extra });
    };

    // /labels
    if (parts[0] === 'labels' && parts.length === 1 && method === 'POST') {
      const name = (body as { name: string }).name;
      if (this.labels.has(name))
        return json(422, { message: 'Validation Failed', errors: [{ code: 'already_exists' }] });
      if (name.length > 50) return json(422, { message: 'Validation Failed' });
      this.labels.add(name);
      return json(201, { name });
    }
    if (parts[0] !== 'issues') return json(404, { message: 'Not Found' });

    // /issues
    if (parts.length === 1) {
      if (method === 'GET') {
        const want = (url.searchParams.get('labels') ?? '').split(',').filter(Boolean);
        const state = url.searchParams.get('state') ?? 'open';
        const perPage = Math.min(Number(url.searchParams.get('per_page') ?? 30), this.perPageMax);
        const page = Number(url.searchParams.get('page') ?? 1);
        const all = this.issues.filter(
          (i) =>
            (state === 'all' || i.state === state) &&
            want.every((w) => i.labels.some((l) => (typeof l === 'string' ? l : l.name) === w)),
        );
        const slice = all.slice((page - 1) * perPage, page * perPage);
        const extra: Record<string, string> = {};
        if (page * perPage < all.length) {
          const next = new URL(url);
          next.searchParams.set('page', String(page + 1));
          extra.link = `<${next.toString()}>; rel="next"`;
        }
        return conditional(200, slice, extra);
      }
      if (method === 'POST') {
        const b = body as { title: string; body: string; labels: string[] };
        for (const l of b.labels) {
          if (!this.labels.has(l)) return json(422, { message: `label ${l} does not exist (mock)` });
        }
        const issue = this.addIssue({
          title: b.title,
          body: b.body,
          labels: b.labels.map((name) => ({ name })),
        });
        return json(201, issue);
      }
      return json(404, { message: 'Not Found' });
    }

    const number = Number(parts[1]);
    const issue = this.issues.find((i) => i.number === number);
    if (!issue) return json(404, { message: 'Not Found' });

    if (parts.length === 2) {
      if (method === 'GET') return conditional(200, issue);
      if (method === 'PATCH') {
        const p = body as Partial<GitHubIssue>;
        if (p.body !== undefined) issue.body = p.body;
        if (p.state) {
          issue.state = p.state;
          issue.state_reason = p.state === 'open' ? 'reopened' : (p.state_reason ?? 'completed');
        }
        issue.updated_at = this.now();
        return json(200, issue);
      }
    }
    if (parts.length === 3 && parts[2] === 'comments') {
      if (method === 'GET') {
        const list = this.comments.get(number) ?? [];
        const perPage = Math.min(Number(url.searchParams.get('per_page') ?? 30), this.perPageMax);
        const page = Number(url.searchParams.get('page') ?? 1);
        const extra: Record<string, string> = {};
        if (page * perPage < list.length) {
          const next = new URL(url);
          next.searchParams.set('page', String(page + 1));
          extra.link = `<${next.toString()}>; rel="next"`;
        }
        return conditional(200, list.slice((page - 1) * perPage, page * perPage), extra);
      }
      if (method === 'POST') {
        issue.updated_at = this.now();
        return json(201, this.addComment(number, (body as { body: string }).body));
      }
    }
    return json(404, { message: 'Not Found' });
  };
}
