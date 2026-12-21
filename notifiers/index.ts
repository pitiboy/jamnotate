/**
 * Notifications framework: turns gateway write events into short notifications and fans them out to the
 * adapters enabled by environment variables. Runs after a successful write; failures are logged (without
 * secrets) and never fail the request.
 */
import { readVar, type Env, type Locale } from '../shared/config-schema';
import { shorten } from '../shared/issue-format';
import type { GatewayEvent, Logger } from '../gateway/core/gateway';
import type { FetchFn, Notification, NotifierAdapter } from './types';
import { NotifyError } from './types';
import { emailFromEnv } from './email';
import { ntfyFromEnv } from './ntfy';
import { telegramFromEnv } from './telegram';

export type { Notification, NotifierAdapter } from './types';

const TEXT: Record<Locale, Record<GatewayEvent['type'], string>> = {
  hu: {
    'thread.created': 'Új komment: {author} · {page}',
    'reply.created': 'Új válasz: {author} · {page}',
    'thread.resolved': 'Lezárt szál: {author} · {page}',
  },
  en: {
    'thread.created': 'New comment by {author} on {page}',
    'reply.created': 'New reply by {author} on {page}',
    'thread.resolved': 'Thread resolved by {author} on {page}',
  },
};

export const EXCERPT_LENGTH = 140;
export const QUOTE_LENGTH = 100;

export interface BuildOptions {
  locale: Locale;
  siteUrl?: string;
  notifyExcerpt: boolean;
}

export function buildNotification(event: GatewayEvent, o: BuildOptions): Notification {
  const t = event.thread;
  const page = shorten(t.page || '/', 200);
  const author = shorten(event.actor.name, 80);
  const text = event.type === 'reply.created' ? (event.reply?.body ?? '') : t.body;
  const pageUrl = o.siteUrl ? `${o.siteUrl}${t.page || '/'}#jamnotate-${t.id}` : undefined;
  const n: Notification = {
    type: event.type,
    locale: o.locale,
    title: TEXT[o.locale][event.type].replace('{author}', author).replace('{page}', page),
    excerpt: event.type === 'thread.resolved' ? '' : shorten(text, EXCERPT_LENGTH),
    author,
    page,
    issueUrl: event.issueUrl,
    link: pageUrl ?? event.issueUrl,
  };
  if (pageUrl) n.pageUrl = pageUrl;
  if (o.notifyExcerpt && t.anchor) n.quote = shorten(t.anchor.exact, QUOTE_LENGTH);
  return n;
}

export interface NotifierOptions {
  fetch?: FetchFn;
  log: Logger;
  timeoutMs?: number;
  /** Override the registered adapters (tests). */
  factories?: readonly (readonly [string, AdapterFactory])[];
}

/** Builds an adapter from env, or returns null when its variables are not set. Throws on invalid values. */
export type AdapterFactory = (env: Env) => NotifierAdapter | null;

/** Registered adapters, in the order they are called. */
export const ADAPTERS: readonly (readonly [string, AdapterFactory])[] = [
  ['telegram', telegramFromEnv],
  ['ntfy', ntfyFromEnv],
  ['email', emailFromEnv],
];

/** The adapters whose required env vars are set. Invalid values disable the adapter with a log line. */
export function enabledAdapters(
  env: Env,
  log: Logger,
  factories: readonly (readonly [string, AdapterFactory])[] = ADAPTERS,
): NotifierAdapter[] {
  const out: NotifierAdapter[] = [];
  for (const [name, make] of factories) {
    try {
      const a = make(env);
      if (a) out.push(a);
    } catch (e) {
      log.error('notifier disabled: invalid configuration', { adapter: name, detail: (e as Error).message });
    }
  }
  return out;
}

async function withTimeout(p: Promise<void>, ms: number, adapter: string): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new NotifyError(adapter, null)), ms);
  });
  try {
    await Promise.race([p, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Build the gateway's `onEvent` hook from env, or undefined when no adapter is enabled.
 * Each adapter runs independently; one failing adapter does not stop the others.
 */
export function createNotifier(
  env: Env,
  opts: NotifierOptions,
): ((e: GatewayEvent) => Promise<void>) | undefined {
  const adapters = enabledAdapters(env, opts.log, opts.factories);
  if (adapters.length === 0) return undefined;
  let build: BuildOptions;
  try {
    build = {
      locale: (readVar(env, 'JAMNOTATE_LOCALE') as Locale | undefined) ?? 'hu',
      notifyExcerpt: (readVar(env, 'JAMNOTATE_NOTIFY_EXCERPT') as boolean | undefined) ?? false,
    };
    const siteUrl = readVar(env, 'JAMNOTATE_SITE_URL') as string | undefined;
    if (siteUrl) build.siteUrl = siteUrl;
  } catch (e) {
    // A bad notification setting must never take the gateway down: disable notifications instead.
    opts.log.error('notifier disabled: invalid configuration', { detail: (e as Error).message });
    return undefined;
  }
  const fetchFn: FetchFn = opts.fetch ?? ((i, init) => fetch(i, init));
  return async (event) => {
    const n = buildNotification(event, build);
    const results = await Promise.allSettled(
      adapters.map((a) => {
        const ms = opts.timeoutMs ?? 5000;
        const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(ms) : undefined;
        const f: FetchFn = (i, init) => fetchFn(i, { ...init, ...(signal ? { signal } : {}) });
        return withTimeout(a.send(n, f), ms, a.name);
      }),
    );
    results.forEach((r, i) => {
      if (r.status === 'rejected') {
        const err = r.reason;
        opts.log.warn('notification failed', {
          adapter: adapters[i]?.name,
          status: err instanceof NotifyError ? err.status : null,
          event: event.type,
          thread: event.thread.id,
        });
      }
    });
  };
}
