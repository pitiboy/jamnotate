/** Input validation for the gateway API. Every limit is explicit; unknown fields are dropped. */
import type { CreateThreadInput, TextAnchor } from '../../shared/types';
import { GatewayError } from './errors';

export const LIMITS = {
  /** Raw request body in bytes. */
  bodyBytes: 32 * 1024,
  comment: 5000,
  exact: 2000,
  context: 64,
  page: 512,
  headingId: 100,
  variant: 50,
} as const;

// Control characters except tab and newline.
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

function bad(detail: string): GatewayError {
  return new GatewayError('bad_request', detail);
}

function obj(v: unknown, what: string): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw bad(`${what} must be an object`);
  return v as Record<string, unknown>;
}

function text(v: unknown, what: string, max: number, opts: { min?: number; trim?: boolean } = {}): string {
  if (typeof v !== 'string') throw bad(`${what} must be a string`);
  let s = v.replace(CONTROL, '');
  if (opts.trim !== false) s = s.trim();
  if (s.length < (opts.min ?? 0)) throw bad(`${what} too short`);
  if (s.length > max) throw bad(`${what} too long`);
  return s;
}

export function validatePage(v: unknown): string {
  const page = text(v, 'page', LIMITS.page, { min: 1 });
  if (!/^\/[^\s?#]*$/.test(page)) throw bad('page must be a path');
  return page;
}

export function validateAnchor(v: unknown): TextAnchor {
  const o = obj(v, 'anchor');
  const anchor: TextAnchor = {
    exact: text(o.exact, 'anchor.exact', LIMITS.exact, { min: 1 }),
    prefix: text(o.prefix ?? '', 'anchor.prefix', LIMITS.context, { trim: false }),
    suffix: text(o.suffix ?? '', 'anchor.suffix', LIMITS.context, { trim: false }),
  };
  if (o.headingId !== undefined && o.headingId !== null && o.headingId !== '') {
    const h = text(o.headingId, 'anchor.headingId', LIMITS.headingId);
    if (!/^[\w\-:.]+$/.test(h)) throw bad('anchor.headingId invalid');
    anchor.headingId = h;
  }
  return anchor;
}

export function validateComment(v: unknown): string {
  return text(v, 'body', LIMITS.comment, { min: 1 });
}

export function validateCreate(v: unknown): CreateThreadInput {
  const o = obj(v, 'body');
  const input: CreateThreadInput = {
    page: validatePage(o.page),
    anchor: validateAnchor(o.anchor),
    body: validateComment(o.body),
  };
  if (o.variant !== undefined && o.variant !== null && o.variant !== '') {
    const variant = text(o.variant, 'variant', LIMITS.variant);
    if (!/^[\w-]+$/.test(variant)) throw bad('variant invalid');
    input.variant = variant;
  }
  return input;
}

export function validateReply(v: unknown): string {
  return validateComment(obj(v, 'body').body);
}

export function validateResolve(v: unknown): 'completed' | 'orphaned' {
  const reason = v === null || v === undefined ? undefined : obj(v, 'body').reason;
  if (reason === undefined || reason === 'completed') return 'completed';
  if (reason === 'orphaned') return 'orphaned';
  throw bad('reason invalid');
}

export function validateReanchor(v: unknown): TextAnchor {
  return validateAnchor(obj(v, 'body').anchor);
}

export function validateId(v: string): number {
  if (!/^[1-9]\d{0,8}$/.test(v)) throw bad('id invalid');
  return Number(v);
}
