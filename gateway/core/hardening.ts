/**
 * Request hardening for the gateway: origin checks (CSRF), content type, body size, per-user rate limits.
 */
import { GatewayError } from './errors';
import { LIMITS } from './validation';

const SAFE_METHODS = new Set(['GET', 'HEAD']);

/**
 * Same-origin policy for the API. State-changing requests must carry an `Origin` equal to the API's own
 * origin or one of `allowedOrigins`. Safe requests with a foreign `Origin` are refused as well.
 * No CORS headers are ever sent, so browsers block cross-origin reads in any case.
 */
export function checkOrigin(request: Request, allowedOrigins: readonly string[]): void {
  const own = new URL(request.url).origin;
  const origin = request.headers.get('origin');
  const allowed = (o: string): boolean => o === own || allowedOrigins.includes(o);
  if (SAFE_METHODS.has(request.method.toUpperCase())) {
    if (origin && origin !== 'null' && !allowed(origin))
      throw new GatewayError('forbidden', `origin ${origin}`);
    if (origin === 'null') throw new GatewayError('forbidden', 'opaque origin');
    return;
  }
  if (!origin || !allowed(origin)) throw new GatewayError('forbidden', `origin ${origin ?? '(none)'}`);
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'same-site' && !allowedOrigins.includes(origin)) {
    throw new GatewayError('forbidden', `sec-fetch-site ${site}`);
  }
}

/** POST bodies must be JSON (a non-simple content type, so cross-site forms cannot send them). */
export function checkContentType(request: Request): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;
  const type = (request.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase();
  if (type !== 'application/json') throw new GatewayError('unsupported_media_type', `content-type ${type}`);
}

/** Read the body as text, refusing more than `max` bytes (checked before and while reading). */
export async function readBodyLimited(request: Request, max = LIMITS.bodyBytes): Promise<string> {
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (declared > max) throw new GatewayError('payload_too_large', `content-length ${declared}`);
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      throw new GatewayError('payload_too_large', `body over ${max} bytes`);
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    all.set(c, off);
    off += c.byteLength;
  }
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(all);
  } catch {
    throw new GatewayError('bad_request', 'body is not UTF-8');
  }
}

export interface RateLimiter {
  /** Take one token for `key`; returns seconds to wait when the limit is exceeded, else 0. */
  take(key: string, limitPerMinute: number): number;
}

/**
 * Fixed-window, in-memory rate limiter. On Cloudflare each isolate has its own memory, so this limits
 * per instance (a burst spread over isolates gets more). Plug in a KV/Durable Object backed limiter for
 * strict global limits.
 */
export class MemoryRateLimiter implements RateLimiter {
  private readonly windows = new Map<string, { start: number; count: number }>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  take(key: string, limitPerMinute: number): number {
    if (limitPerMinute <= 0) return 0;
    const t = this.now();
    const w = this.windows.get(key);
    if (!w || t - w.start >= 60_000) {
      if (this.windows.size > 10_000) {
        // Evict expired windows only; active users keep their counts.
        for (const [k, v] of this.windows) if (t - v.start >= 60_000) this.windows.delete(k);
      }
      this.windows.set(key, { start: t, count: 1 });
      return 0;
    }
    if (w.count >= limitPerMinute) return Math.max(1, Math.ceil((w.start + 60_000 - t) / 1000));
    w.count++;
    return 0;
  }
}
