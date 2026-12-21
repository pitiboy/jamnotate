/**
 * Core of the jamnotate configuration: types, the public (bundle) variables and value parsing.
 * The browser bundle imports only this file; `config-schema.ts` adds the server and secret variables.
 *
 * The single source of truth for jamnotate configuration.
 *
 * Every variable is a build variable of this repository:
 * - `public` variables are baked into the browser bundle and may be overridden at runtime.
 * - `server` variables are only read by the gateway (not secret, but not needed in the browser).
 * - `secret` variables are only read by the gateway or CI and must never reach the bundle.
 */

export type VarKind = 'public' | 'server' | 'secret';
export type VarUse = 'bundle' | 'gateway' | 'ci';
export type VarType =
  'string' | 'boolean' | 'integer' | 'enum' | 'url' | 'gateway-url' | 'repo' | 'list' | 'label';

export interface VarDef {
  readonly name: string;
  readonly kind: VarKind;
  readonly usedIn: readonly VarUse[];
  readonly type: VarType;
  readonly values?: readonly string[];
  readonly default?: string;
  /** Required where it is used (the gateway refuses to start without it). */
  readonly required?: boolean;
  readonly example: string;
  readonly description: string;
  /** Runtime key for public variables (`window.JAMNOTATE_CONFIG` / `data-*`). */
  readonly key?: string;
}

export const LOCALES = ['hu', 'en'] as const;
export const POSITIONS = ['bottom-right', 'bottom-left', 'top-right', 'top-left'] as const;
export const THEMES = ['auto', 'light', 'dark'] as const;
export const EMAIL_PROVIDERS = ['resend', 'mailgun'] as const;

export type Locale = (typeof LOCALES)[number];
export type Position = (typeof POSITIONS)[number];
export type Theme = (typeof THEMES)[number];
export type EmailProvider = (typeof EMAIL_PROVIDERS)[number];

export const PUBLIC_VARS: readonly VarDef[] = [
  // ---- public: baked into the bundle ----
  {
    name: 'JAMNOTATE_GATEWAY_URL',
    kind: 'public',
    usedIn: ['bundle'],
    type: 'gateway-url',
    default: '/api/jamnotate',
    example: '/api/jamnotate',
    description: 'Base URL of the gateway API. Same-origin path recommended.',
    key: 'gatewayUrl',
  },
  {
    name: 'JAMNOTATE_LOCALE',
    kind: 'public',
    usedIn: ['bundle', 'gateway'],
    type: 'enum',
    values: LOCALES,
    default: 'hu',
    example: 'en',
    description: 'UI language (and the language of notifications).',
    key: 'locale',
  },
  {
    name: 'JAMNOTATE_POSITION',
    kind: 'public',
    usedIn: ['bundle'],
    type: 'enum',
    values: POSITIONS,
    default: 'bottom-right',
    example: 'bottom-left',
    description: 'Corner of the floating toggle button.',
    key: 'position',
  },
  {
    name: 'JAMNOTATE_THEME',
    kind: 'public',
    usedIn: ['bundle'],
    type: 'enum',
    values: THEMES,
    default: 'auto',
    example: 'dark',
    description: '`auto` follows `prefers-color-scheme` and the host `data-theme` attribute.',
    key: 'theme',
  },
  {
    name: 'JAMNOTATE_AUTOCLOSE_ORPHANED',
    kind: 'public',
    usedIn: ['bundle', 'gateway'],
    type: 'boolean',
    default: 'false',
    example: 'true',
    description: 'Close threads whose text can no longer be found. The gateway enforces its own copy.',
    key: 'autocloseOrphaned',
  },
];

export class ConfigError extends Error {
  constructor(
    readonly variable: string,
    message: string,
  ) {
    super(`${variable}: ${message}`);
    this.name = 'ConfigError';
  }
}

export type Env = Readonly<Record<string, string | undefined>>;

const REPO_RE = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const LABEL_RE = /^[a-z0-9][a-z0-9_-]{0,19}$/;

function isHttpUrl(value: string, allowHttpLocal = true): boolean {
  let u: URL;
  try {
    u = new URL(value);
  } catch {
    return false;
  }
  if (u.username || u.password) return false;
  if (u.protocol === 'https:') return true;
  return (
    allowHttpLocal && u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')
  );
}

export type ParsedValue = string | boolean | number | readonly string[];

/** Parse and validate one raw value against its definition. Throws `ConfigError`. */
export function parseValue(def: VarDef, raw: string): ParsedValue {
  const value = raw.trim();
  switch (def.type) {
    case 'boolean':
      if (/^(true|1|yes)$/i.test(value)) return true;
      if (/^(false|0|no|)$/i.test(value)) return false;
      throw new ConfigError(def.name, 'expected true or false');
    case 'integer': {
      if (!/^\d{1,6}$/.test(value)) throw new ConfigError(def.name, 'expected a non-negative integer');
      return Number(value);
    }
    case 'enum':
      if (!def.values?.includes(value)) {
        throw new ConfigError(def.name, `expected one of ${def.values?.join(', ')}`);
      }
      return value;
    case 'url':
      if (!isHttpUrl(value)) throw new ConfigError(def.name, 'expected an https URL');
      return value.replace(/\/+$/, '');
    case 'gateway-url':
      if (/^\/(?!\/)[\w\-./~%]*$/.test(value) || isHttpUrl(value)) return value.replace(/\/+$/, '') || '/';
      throw new ConfigError(def.name, 'expected a same-origin path like /api/jamnotate or an https URL');
    case 'repo':
      if (!REPO_RE.test(value)) throw new ConfigError(def.name, 'expected owner/name');
      return value;
    case 'label':
      if (!LABEL_RE.test(value)) {
        throw new ConfigError(def.name, 'expected 1-20 chars of a-z, 0-9, - or _');
      }
      return value;
    case 'list':
      return value
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
    case 'string':
      if (value.length > 2048) throw new ConfigError(def.name, 'value too long');
      return value;
  }
}

/** Raw value from env, or the default, or undefined. Empty strings count as unset. */
export function rawValue(def: VarDef, env: Env): string | undefined {
  const v = env[def.name];
  if (v !== undefined && v.trim() !== '') return v;
  return def.default;
}

export interface PublicConfig {
  gatewayUrl: string;
  locale: Locale;
  position: Position;
  theme: Theme;
  autocloseOrphaned: boolean;
}

/**
 * Read the public (bundle) configuration from build env. Only `public` variables are read, so secrets can
 * never be baked into the bundle through this path. Throws `ConfigError` on invalid values.
 */
export function readPublicConfig(env: Env): PublicConfig {
  const out: Record<string, ParsedValue> = {};
  for (const def of PUBLIC_VARS) {
    const raw = rawValue(def, env);
    if (raw === undefined) throw new ConfigError(def.name, 'missing');
    out[def.key as string] = parseValue(def, raw);
  }
  return out as unknown as PublicConfig;
}
