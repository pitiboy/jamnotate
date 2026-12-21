/**
 * Cloudflare Pages Function adapter. Mount it at `functions/api/jamnotate/[[path]].ts`:
 *
 *   import { createPagesHandler } from 'jamnotate/gateway/cloudflare';
 *   export const onRequest = createPagesHandler();
 *
 * Secrets come from the Pages project's environment variables (encrypted): `JAMNOTATE_GITHUB_TOKEN`, ...
 * Every request must carry a valid Cloudflare Access JWT; protect the whole site (or at least
 * `/api/jamnotate/*`) with an Access application.
 */
import { readVar, type Env } from '../../shared/config-schema';
import { errorResponse } from '../core/errors';
import {
  consoleLogger,
  createGatewayFromEnv,
  type GatewayEvent,
  type GatewayOptions,
  type Logger,
} from '../core/gateway';
import { createAccessVerifier } from './access';
import { createNotifier } from '../../notifiers';

/** The subset of the Pages Functions `EventContext` the adapter uses. */
export interface PagesContext {
  request: Request;
  env: Env;
  waitUntil(promise: Promise<unknown>): void;
}

export interface PagesHandlerOptions {
  basePath?: string;
  log?: Logger;
  fetch?: GatewayOptions['fetch'];
  /** Factory for the write-event hook (notifications), built from the env once. */
  onEventFactory?: (env: Env, log: Logger) => ((event: GatewayEvent) => Promise<void>) | undefined;
  /** Overrides for tests (JWKS source, fetch for the JWKS). */
  access?: Partial<Parameters<typeof createAccessVerifier>[0]>;
}

type Handler = (ctx: PagesContext) => Promise<Response>;

export function createPagesHandler(options: PagesHandlerOptions = {}): Handler {
  const log = options.log ?? consoleLogger;
  // One gateway per env object (env is stable per deployment/isolate).
  const cache = new WeakMap<object, ReturnType<typeof createGatewayFromEnv>>();

  const build = (env: Env): ReturnType<typeof createGatewayFromEnv> | null => {
    let teamDomain: string | undefined;
    let audience: string | undefined;
    try {
      teamDomain = readVar(env, 'JAMNOTATE_ACCESS_TEAM_DOMAIN') as string | undefined;
      audience = readVar(env, 'JAMNOTATE_ACCESS_AUD') as string | undefined;
    } catch (e) {
      log.error('gateway not configured', { detail: (e as Error).message });
      return null;
    }
    if (!teamDomain || !audience) {
      log.error('gateway not configured', {
        detail: 'JAMNOTATE_ACCESS_TEAM_DOMAIN and JAMNOTATE_ACCESS_AUD are required',
      });
      return null;
    }
    const onEvent = (
      options.onEventFactory ??
      ((e, l) => createNotifier(e, { log: l, ...(options.fetch ? { fetch: options.fetch } : {}) }))
    )(env, log);
    return createGatewayFromEnv(env, {
      identity: createAccessVerifier({ teamDomain, audience, log, ...options.access }),
      log,
      ...(options.basePath ? { basePath: options.basePath } : {}),
      ...(options.fetch ? { fetch: options.fetch } : {}),
      ...(onEvent ? { onEvent } : {}),
    });
  };

  return async (ctx) => {
    let gateway = cache.get(ctx.env);
    if (!gateway) {
      const built = build(ctx.env);
      if (!built) return errorResponse('not_configured');
      gateway = built;
      cache.set(ctx.env, gateway);
    }
    return gateway.handle(ctx.request, { waitUntil: (p) => ctx.waitUntil(p) });
  };
}

export { createAccessVerifier } from './access';
