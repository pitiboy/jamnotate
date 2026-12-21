import type { Locale } from '../shared/config-core';

export type NotificationType = 'thread.created' | 'reply.created' | 'thread.resolved';

/** What every adapter receives. Plain text only; adapters escape for their own format. */
export interface Notification {
  type: NotificationType;
  locale: Locale;
  /** One-line summary, e.g. "New comment by Ada on /guide/intro". */
  title: string;
  /** Short excerpt of the comment or reply (never the full text). */
  excerpt: string;
  /** Short excerpt of the commented page text; only when JAMNOTATE_NOTIFY_EXCERPT=true. */
  quote?: string;
  author: string;
  page: string;
  /** Link to the page (with #jamnotate-<id>) when JAMNOTATE_SITE_URL is set. */
  pageUrl?: string;
  /** Link to the GitHub issue. */
  issueUrl: string;
  /** Preferred link: the page if known, else the issue. */
  link: string;
}

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export interface NotifierAdapter {
  readonly name: string;
  send(n: Notification, fetchFn: FetchFn): Promise<void>;
}

/** Thrown by adapters; carries only safe details (never tokens or URLs with tokens). */
export class NotifyError extends Error {
  constructor(
    readonly adapter: string,
    readonly status: number | null,
  ) {
    super(`${adapter} failed${status ? ` with HTTP ${status}` : ''}`);
    this.name = 'NotifyError';
  }
}

/** POST helper: throws a NotifyError on network errors and non-2xx answers, body discarded. */
export async function post(adapter: string, fetchFn: FetchFn, url: string, init: RequestInit): Promise<void> {
  let res: Response;
  try {
    res = await fetchFn(url, { ...init, method: 'POST', redirect: 'error' });
  } catch {
    throw new NotifyError(adapter, null);
  }
  await res.body?.cancel().catch(() => undefined);
  if (!res.ok) throw new NotifyError(adapter, res.status);
}
