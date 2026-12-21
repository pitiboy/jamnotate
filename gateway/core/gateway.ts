/**
 * Platform-independent gateway: routes `/api/jamnotate/*` requests to the thread service.
 * Adapters (e.g. `gateway/cloudflare`) provide identity verification and the environment.
 */
import { ConfigError, readGatewayConfig, type Env, type GatewayConfig } from '../../shared/config-schema';
import type { Author, CreateThreadInput, PublicAuthor, Reply, TextAnchor, Thread } from '../../shared/types';
import { GatewayError, errorResponse, jsonResponse } from './errors';
import { GitHubClient, type FetchLike } from './github';
import {
  MemoryRateLimiter,
  checkContentType,
  checkOrigin,
  readBodyLimited,
  type RateLimiter,
} from './hardening';
import { ThreadService } from './service';
import {
  validateCreate,
  validateId,
  validatePage,
  validateReanchor,
  validateReply,
  validateResolve,
} from './validation';

export interface IdentityVerifier {
  /** The signed-in user, or null when the request is not authenticated. */
  verify(request: Request): Promise<Author | null>;
}

export type GatewayEventType = 'thread.created' | 'reply.created' | 'thread.resolved';

export interface GatewayEvent {
  type: GatewayEventType;
  thread: Thread;
  reply?: Reply;
  actor: Author;
  /** Link to the GitHub issue (private repo). */
  issueUrl: string;
}

export interface Logger {
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

export const consoleLogger: Logger = {
  info: (m, f) => console.info(JSON.stringify({ level: 'info', msg: m, ...f })),
  warn: (m, f) => console.warn(JSON.stringify({ level: 'warn', msg: m, ...f })),
  error: (m, f) => console.error(JSON.stringify({ level: 'error', msg: m, ...f })),
};

export interface ExecutionContext {
  waitUntil?(promise: Promise<unknown>): void;
}

export interface GatewayOptions {
  identity: IdentityVerifier;
  fetch?: FetchLike;
  basePath?: string;
  githubApiUrl?: string;
  log?: Logger;
  /** Per-user rate limiter; defaults to an in-memory limiter. */
  rateLimiter?: RateLimiter;
  /** Called after each successful write; failures are logged and never fail the request. */
  onEvent?: (event: GatewayEvent) => Promise<void> | void;
}

/** The core operations, usable without HTTP. */
export interface GatewayCore {
  verify(request: Request): Promise<Author | null>;
  me(user: Author): PublicAuthor;
  listThreads(page: string): Promise<Thread[]>;
  getThread(id: number): Promise<Thread>;
  createThread(input: CreateThreadInput, user: Author): Promise<Thread>;
  reply(id: number, text: string, user: Author): Promise<{ reply: Reply; thread: Thread }>;
  resolve(id: number, reason: 'completed' | 'orphaned', user: Author): Promise<Thread>;
  reopen(id: number, user: Author): Promise<Thread>;
  reanchor(id: number, anchor: TextAnchor, user: Author): Promise<Thread>;
}

export interface Gateway {
  readonly core: GatewayCore;
  readonly config: GatewayConfig;
  handle(request: Request, ctx?: ExecutionContext): Promise<Response>;
}

export function createCore(config: GatewayConfig, opts: GatewayOptions): GatewayCore {
  const gh = new GitHubClient({
    token: config.githubToken,
    owner: config.repo.owner,
    repo: config.repo.name,
    ...(opts.fetch ? { fetch: opts.fetch } : {}),
    ...(opts.githubApiUrl ? { apiUrl: opts.githubApiUrl } : {}),
  });
  const service = new ThreadService(gh, { label: config.label, autocloseOrphaned: config.autocloseOrphaned });
  return {
    verify: (request) => opts.identity.verify(request),
    me: (user) => ({ name: user.name }),
    listThreads: (page) => service.listThreads(page),
    getThread: (id) => service.getThread(id),
    createThread: (input, user) => service.createThread(input, user),
    reply: (id, text, user) => service.reply(id, text, user),
    resolve: (id, reason) => service.resolve(id, reason),
    reopen: (id) => service.reopen(id),
    reanchor: (id, anchor) => service.reanchor(id, anchor),
  };
}

const issueUrl = (config: GatewayConfig, id: number): string =>
  `https://github.com/${config.repo.owner}/${config.repo.name}/issues/${id}`;

async function readJson(request: Request): Promise<unknown> {
  const raw = await readBodyLimited(request);
  if (raw.trim() === '') return null;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new GatewayError('bad_request', 'invalid JSON');
  }
}

export function createGateway(config: GatewayConfig, opts: GatewayOptions): Gateway {
  const core = createCore(config, opts);
  const base = (opts.basePath ?? '/api/jamnotate').replace(/\/+$/, '');
  const log = opts.log ?? consoleLogger;
  const limiter = opts.rateLimiter ?? new MemoryRateLimiter();

  /** One audit line per successful write. Contains no comment text. */
  const audit = (user: Author, action: string, thread: number): void =>
    log.info('audit', { audit: true, user: user.email ?? user.name, action, thread });

  const emit = (event: GatewayEvent, ctx?: ExecutionContext): void => {
    if (!opts.onEvent) return;
    const p = (async () => {
      try {
        await opts.onEvent?.(event);
      } catch (e) {
        log.warn('notification failed', {
          event: event.type,
          thread: event.thread.id,
          error: e instanceof Error ? e.name : 'unknown',
        });
      }
    })();
    if (ctx?.waitUntil) ctx.waitUntil(p);
  };

  async function route(request: Request, user: Author, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname.slice(base.length) || '/';
    const method = request.method.toUpperCase();
    const seg = path.split('/').filter(Boolean);

    if (seg.length === 1 && seg[0] === 'me') {
      if (method !== 'GET') throw new GatewayError('method_not_allowed');
      return jsonResponse(200, { user: core.me(user) });
    }
    if (seg[0] !== 'threads' || seg.length > 3) throw new GatewayError('not_found', `no route ${path}`);

    if (seg.length === 1) {
      if (method === 'GET') {
        const page = validatePage(url.searchParams.get('page'));
        return jsonResponse(200, { threads: await core.listThreads(page) });
      }
      if (method === 'POST') {
        const thread = await core.createThread(validateCreate(await readJson(request)), user);
        audit(user, 'thread.create', thread.id);
        emit({ type: 'thread.created', thread, actor: user, issueUrl: issueUrl(config, thread.id) }, ctx);
        return jsonResponse(201, { thread });
      }
      throw new GatewayError('method_not_allowed');
    }

    const id = validateId(seg[1] as string);
    if (seg.length === 2) {
      if (method !== 'GET') throw new GatewayError('method_not_allowed');
      return jsonResponse(200, { thread: await core.getThread(id) });
    }
    if (method !== 'POST') throw new GatewayError('method_not_allowed');
    switch (seg[2]) {
      case 'replies': {
        const { reply, thread } = await core.reply(id, validateReply(await readJson(request)), user);
        audit(user, 'reply.create', id);
        emit({ type: 'reply.created', thread, reply, actor: user, issueUrl: issueUrl(config, id) }, ctx);
        return jsonResponse(201, { reply });
      }
      case 'resolve': {
        const reason = validateResolve(await readJson(request));
        const thread = await core.resolve(id, reason, user);
        audit(user, reason === 'orphaned' ? 'thread.autoclose' : 'thread.resolve', id);
        emit({ type: 'thread.resolved', thread, actor: user, issueUrl: issueUrl(config, id) }, ctx);
        return jsonResponse(200, { thread });
      }
      case 'reopen': {
        const thread = await core.reopen(id, user);
        audit(user, 'thread.reopen', id);
        return jsonResponse(200, { thread });
      }
      case 'anchor': {
        const thread = await core.reanchor(id, validateReanchor(await readJson(request)), user);
        audit(user, 'thread.reanchor', id);
        return jsonResponse(200, { thread });
      }
      default:
        throw new GatewayError('not_found', `no route ${path}`);
    }
  }

  async function handle(request: Request, ctx?: ExecutionContext): Promise<Response> {
    try {
      const url = new URL(request.url);
      if (url.pathname !== base && !url.pathname.startsWith(`${base}/`)) throw new GatewayError('not_found');
      const method = request.method.toUpperCase();
      if (method !== 'GET' && method !== 'POST') throw new GatewayError('method_not_allowed', method);
      checkOrigin(request, config.allowedOrigins);
      const user = await core.verify(request);
      if (!user) throw new GatewayError('unauthorized', 'no verified identity');
      checkContentType(request);
      const key = (user.email ?? user.name).toLowerCase();
      const writes = config.rateLimitPerMinute;
      const wait =
        method === 'POST'
          ? limiter.take(`w:${key}`, writes)
          : limiter.take(`r:${key}`, Math.max(60, writes * 12));
      if (wait > 0) throw new GatewayError('rate_limited', `user rate limit (${method})`, wait);
      return await route(request, user, ctx);
    } catch (e) {
      if (e instanceof GatewayError) {
        const level = e.status >= 500 ? 'error' : 'info';
        log[level]('request failed', { code: e.code, detail: e.detail });
        return errorResponse(e.code, e.retryAfter);
      }
      log.error('unexpected error', { error: e instanceof Error ? e.name : 'unknown' });
      return errorResponse('internal');
    }
  }

  return { core, config, handle };
}

/**
 * Build a gateway from environment variables. Invalid configuration never throws: every request then
 * fails with the generic `not_configured` error and the reason is logged server-side.
 */
export function createGatewayFromEnv(env: Env, opts: GatewayOptions): Pick<Gateway, 'handle'> {
  let gateway: Gateway | null = null;
  let configError: string | null = null;
  try {
    gateway = createGateway(readGatewayConfig(env), opts);
  } catch (e) {
    configError = e instanceof ConfigError ? e.message : 'invalid configuration';
  }
  const log = opts.log ?? consoleLogger;
  return {
    handle: async (request, ctx) => {
      if (gateway) return gateway.handle(request, ctx);
      log.error('gateway not configured', { detail: configError });
      return errorResponse('not_configured');
    },
  };
}
