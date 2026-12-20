/** Browser client for the gateway API. Same-origin cookies only; never handles tokens. */
import type { CreateThreadInput, ErrorCode, Reply, TextAnchor, Thread } from '../../shared/types';

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode | 'network',
    readonly status: number,
  ) {
    super(code);
    this.name = 'ApiError';
  }
}

export interface Api {
  me(): Promise<{ name: string }>;
  listThreads(page: string): Promise<Thread[]>;
  getThread(id: number): Promise<Thread>;
  createThread(input: CreateThreadInput): Promise<Thread>;
  reply(id: number, body: string): Promise<Reply>;
  resolve(id: number, reason?: 'completed' | 'orphaned'): Promise<Thread>;
  reopen(id: number): Promise<Thread>;
  reanchor(id: number, anchor: TextAnchor): Promise<Thread>;
}

const TIMEOUT_MS = 15_000;

export function createApi(baseUrl: string, fetchFn: typeof fetch = (i, o) => fetch(i, o)): Api {
  const base = baseUrl.replace(/\/+$/, '');

  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), TIMEOUT_MS) : null;
    let res: Response;
    try {
      res = await fetchFn(`${base}${path}`, {
        method,
        credentials: 'same-origin',
        headers: {
          accept: 'application/json',
          ...(method === 'POST' ? { 'content-type': 'application/json' } : {}),
        },
        ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
        ...(ctrl ? { signal: ctrl.signal } : {}),
      });
    } catch {
      throw new ApiError('network', 0);
    } finally {
      if (timer) clearTimeout(timer);
    }
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      // Non-JSON (e.g. an Access login page after the session expired).
      throw new ApiError(
        res.status === 401 || res.redirected ? 'unauthorized' : 'upstream_error',
        res.status,
      );
    }
    if (!res.ok) {
      const code = (data as { error?: { code?: ErrorCode } } | null)?.error?.code ?? 'internal';
      throw new ApiError(code, res.status);
    }
    return data as T;
  }

  const id = (n: number): string => String(Math.trunc(n));
  return {
    me: async () => (await call<{ user: { name: string } }>('GET', '/me')).user,
    listThreads: async (page) =>
      (await call<{ threads: Thread[] }>('GET', `/threads?page=${encodeURIComponent(page)}`)).threads,
    getThread: async (n) => (await call<{ thread: Thread }>('GET', `/threads/${id(n)}`)).thread,
    createThread: async (input) => (await call<{ thread: Thread }>('POST', '/threads', input)).thread,
    reply: async (n, body) =>
      (await call<{ reply: Reply }>('POST', `/threads/${id(n)}/replies`, { body })).reply,
    resolve: async (n, reason = 'completed') =>
      (await call<{ thread: Thread }>('POST', `/threads/${id(n)}/resolve`, { reason })).thread,
    reopen: async (n) => (await call<{ thread: Thread }>('POST', `/threads/${id(n)}/reopen`)).thread,
    reanchor: async (n, anchor) =>
      (await call<{ thread: Thread }>('POST', `/threads/${id(n)}/anchor`, { anchor })).thread,
  };
}

/** Map an API error to a message key. */
export function errorKey(
  e: unknown,
):
  | 'error.network'
  | 'error.unauthorized'
  | 'error.forbidden'
  | 'error.not_found'
  | 'error.rate_limited'
  | 'error.invalid'
  | 'error.unavailable'
  | 'error.generic' {
  if (!(e instanceof ApiError)) return 'error.generic';
  switch (e.code) {
    case 'network':
      return 'error.network';
    case 'unauthorized':
      return 'error.unauthorized';
    case 'forbidden':
      return 'error.forbidden';
    case 'not_found':
      return 'error.not_found';
    case 'rate_limited':
      return 'error.rate_limited';
    case 'bad_request':
    case 'payload_too_large':
      return 'error.invalid';
    case 'upstream_error':
    case 'not_configured':
      return 'error.unavailable';
    default:
      return 'error.generic';
  }
}
