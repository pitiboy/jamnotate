/**
 * Minimal GitHub REST client (fetch only): conditional requests with ETags, pagination and rate-limit
 * awareness. Errors are mapped to `GatewayError`s; upstream bodies are never passed through.
 */
import { GatewayError } from './errors';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface GitHubIssue {
  number: number;
  title: string;
  body: string | null;
  state: 'open' | 'closed';
  state_reason?: 'completed' | 'not_planned' | 'reopened' | 'duplicate' | null;
  labels: ({ name?: string } | string)[];
  user: { login: string } | null;
  comments: number;
  created_at: string;
  updated_at: string;
  html_url: string;
  pull_request?: unknown;
}

export interface GitHubComment {
  id: number;
  body: string | null;
  user: { login: string } | null;
  created_at: string;
}

export interface GitHubClientOptions {
  token: string;
  owner: string;
  repo: string;
  fetch?: FetchLike;
  apiUrl?: string;
  /** Maximum pages followed for list calls (100 items each). */
  maxPages?: number;
}

interface CacheEntry {
  etag: string;
  data: unknown;
  next: string | null;
}

const MAX_CACHE = 200;

export class GitHubClient {
  private readonly fetchFn: FetchLike;
  private readonly base: string;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly knownLabels = new Set<string>();

  constructor(private readonly opts: GitHubClientOptions) {
    this.fetchFn = opts.fetch ?? ((input, init) => fetch(input, init));
    const api = (opts.apiUrl ?? 'https://api.github.com').replace(/\/+$/, '');
    this.base = `${api}/repos/${encodeURIComponent(opts.owner)}/${encodeURIComponent(opts.repo)}`;
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    return {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${this.opts.token}`,
      'x-github-api-version': '2022-11-28',
      'user-agent': 'jamnotate-gateway',
      ...extra,
    };
  }

  private async request(
    method: string,
    url: string,
    body?: unknown,
  ): Promise<{ data: unknown; next: string | null; status: number }> {
    const cached = method === 'GET' ? this.cache.get(url) : undefined;
    const headers = this.headers(body !== undefined ? { 'content-type': 'application/json' } : undefined);
    if (cached) headers['if-none-match'] = cached.etag;
    let res: Response;
    try {
      res = await this.fetchFn(url, {
        method,
        headers,
        // Never follow redirects (transferred/renamed issues) with the token attached.
        redirect: 'manual',
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new GatewayError('upstream_error', `network error on ${method} ${this.redact(url)}`);
    }
    if (res.status === 304 && cached) return { data: cached.data, next: cached.next, status: 304 };
    if ((res.status >= 300 && res.status < 400) || res.type === 'opaqueredirect') {
      throw new GatewayError('not_found', `redirect on ${method} ${this.redact(url)}`);
    }
    if (!res.ok) {
      const err = this.mapError(res, method, url);
      if (res.status === 422) {
        // Read the validation codes server-side only (to recognise "already_exists").
        const b = (await res.json().catch(() => null)) as { errors?: { code?: string }[] } | null;
        if (b?.errors?.some((e) => e.code === 'already_exists'))
          throw new GatewayError('bad_request', 'already_exists');
      }
      throw err;
    }
    const data: unknown = res.status === 204 ? null : await res.json().catch(() => null);
    const next = parseNextLink(res.headers.get('link'));
    const etag = res.headers.get('etag');
    if (method === 'GET' && etag) {
      if (this.cache.size >= MAX_CACHE) this.cache.delete(this.cache.keys().next().value as string);
      this.cache.set(url, { etag, data, next });
    }
    return { data, next, status: res.status };
  }

  private redact(url: string): string {
    return url.split('?')[0] ?? url;
  }

  private mapError(res: Response, method: string, url: string): GatewayError {
    const where = `${method} ${this.redact(url)} -> ${res.status}`;
    const remaining = res.headers.get('x-ratelimit-remaining');
    const retryAfter = Number(res.headers.get('retry-after') ?? '');
    const reset = Number(res.headers.get('x-ratelimit-reset') ?? '');
    if (res.status === 429 || (res.status === 403 && (remaining === '0' || retryAfter > 0))) {
      const wait = retryAfter > 0 ? retryAfter : reset > 0 ? Math.max(1, reset - Date.now() / 1000) : 60;
      return new GatewayError('rate_limited', `GitHub rate limit: ${where}`, wait);
    }
    if (res.status === 401) return new GatewayError('not_configured', `GitHub rejected the token: ${where}`);
    if (res.status === 404 || res.status === 410) return new GatewayError('not_found', where);
    if (res.status === 422) return new GatewayError('bad_request', where);
    return new GatewayError('upstream_error', where);
  }

  private async list<T>(url: string): Promise<T[]> {
    const out: T[] = [];
    let next: string | null = url;
    for (let page = 0; next && page < (this.opts.maxPages ?? 10); page++) {
      if (!next.startsWith(`${this.base}/`)) break; // only follow links into the same repo API
      const r = await this.request('GET', next);
      if (Array.isArray(r.data)) out.push(...(r.data as T[]));
      next = r.next;
    }
    return out;
  }

  /** All issues (open and closed) carrying every label in `labels`. One call per 100 issues. */
  listIssues(labels: string[]): Promise<GitHubIssue[]> {
    const q = new URLSearchParams({
      labels: labels.join(','),
      state: 'all',
      per_page: '100',
      sort: 'created',
      direction: 'asc',
    });
    return this.list<GitHubIssue>(`${this.base}/issues?${q.toString()}`).then((all) =>
      all.filter((i) => !i.pull_request),
    );
  }

  async getIssue(number: number): Promise<GitHubIssue> {
    return (await this.request('GET', `${this.base}/issues/${number}`)).data as GitHubIssue;
  }

  async createIssue(input: { title: string; body: string; labels: string[] }): Promise<GitHubIssue> {
    return (await this.request('POST', `${this.base}/issues`, input)).data as GitHubIssue;
  }

  async updateIssue(
    number: number,
    patch: {
      body?: string;
      state?: 'open' | 'closed';
      state_reason?: 'completed' | 'not_planned' | 'reopened';
    },
  ): Promise<GitHubIssue> {
    return (await this.request('PATCH', `${this.base}/issues/${number}`, patch)).data as GitHubIssue;
  }

  listComments(number: number): Promise<GitHubComment[]> {
    return this.list<GitHubComment>(`${this.base}/issues/${number}/comments?per_page=100`);
  }

  async createComment(number: number, body: string): Promise<GitHubComment> {
    return (await this.request('POST', `${this.base}/issues/${number}/comments`, { body }))
      .data as GitHubComment;
  }

  /** Create a label unless it is known to exist. "Already exists" (422) counts as success. */
  async ensureLabel(name: string, color: string, description: string): Promise<void> {
    if (this.knownLabels.has(name)) return;
    try {
      await this.request('POST', `${this.base}/labels`, { name, color, description });
    } catch (e) {
      if (!(e instanceof GatewayError && e.detail === 'already_exists')) throw e;
    }
    this.knownLabels.add(name);
  }
}

export function parseNextLink(link: string | null): string | null {
  if (!link) return null;
  for (const part of link.split(',')) {
    const m = /<([^>]+)>\s*;\s*rel="?next"?/.exec(part);
    if (m) return m[1] ?? null;
  }
  return null;
}
