import type { ErrorCode } from '../../shared/types';

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  method_not_allowed: 405,
  payload_too_large: 413,
  unsupported_media_type: 415,
  rate_limited: 429,
  upstream_error: 502,
  not_configured: 500,
  internal: 500,
};

/** Generic, stable messages. Never include upstream details, tokens or user input. */
const MESSAGE: Record<ErrorCode, string> = {
  bad_request: 'Invalid request',
  unauthorized: 'Authentication required',
  forbidden: 'Not allowed',
  not_found: 'Not found',
  method_not_allowed: 'Method not allowed',
  payload_too_large: 'Request too large',
  unsupported_media_type: 'Unsupported content type',
  rate_limited: 'Too many requests',
  upstream_error: 'Storage unavailable',
  not_configured: 'Service not configured',
  internal: 'Internal error',
};

export class GatewayError extends Error {
  constructor(
    readonly code: ErrorCode,
    /** Server-side detail for logs only; never sent to the client. */
    readonly detail?: string,
    readonly retryAfter?: number,
  ) {
    super(detail ?? code);
    this.name = 'GatewayError';
  }

  get status(): number {
    return STATUS[this.code];
  }
}

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
};

export function jsonResponse(status: number, body: unknown, extra?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...SECURITY_HEADERS, ...extra } });
}

export function errorResponse(code: ErrorCode, retryAfter?: number): Response {
  return jsonResponse(
    STATUS[code],
    { error: { code, message: MESSAGE[code] } },
    retryAfter ? { 'retry-after': String(Math.ceil(retryAfter)) } : undefined,
  );
}
