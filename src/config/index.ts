import {
  ConfigError,
  PUBLIC_VARS,
  parseValue,
  type ParsedValue,
  type PublicConfig,
  type VarDef,
} from '../../shared/config-core';

declare const __JAMNOTATE_BUILD_CONFIG__: PublicConfig | undefined;

export interface RuntimeConfig extends PublicConfig {
  /** Page identifier used to group threads. Defaults to the normalised `location.pathname`. */
  page?: string;
  /** Runtime-only: force the `<mark>` highlight fallback (`'mark'`) instead of the CSS Highlight API. */
  highlightMode?: 'auto' | 'mark';
}

/** Defaults when the code runs outside the esbuild build (tests). */
const FALLBACK: PublicConfig = {
  gatewayUrl: '/api/jamnotate',
  locale: 'hu',
  position: 'bottom-right',
  theme: 'auto',
  autocloseOrphaned: false,
};

export function buildConfig(): PublicConfig {
  return typeof __JAMNOTATE_BUILD_CONFIG__ === 'object' && __JAMNOTATE_BUILD_CONFIG__ !== null
    ? { ...__JAMNOTATE_BUILD_CONFIG__ }
    : { ...FALLBACK };
}

function toKebab(key: string): string {
  return key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

function coerce(def: VarDef, value: unknown): ParsedValue {
  if (typeof value === 'boolean') {
    if (def.type !== 'boolean') throw new ConfigError(def.key as string, 'unexpected boolean');
    return value;
  }
  if (typeof value !== 'string') throw new ConfigError(def.key as string, 'expected a string');
  return parseValue(def, value);
}

export type ConfigSource = Readonly<Record<string, unknown>>;

/**
 * Merge configuration: build defaults < `window.JAMNOTATE_CONFIG` < `data-*` attributes on the script tag.
 * Only public keys (and `page`) are accepted; unknown keys and invalid values are ignored with a warning,
 * so a bad override never breaks the host page.
 */
export function resolveConfig(
  base: PublicConfig,
  windowConfig?: ConfigSource | null,
  dataset?: Readonly<Record<string, string | undefined>> | null,
  warn: (msg: string) => void = (m) => console.warn(`[jamnotate] ${m}`),
): RuntimeConfig {
  const out: RuntimeConfig = { ...base };
  const apply = (source: string, key: string, value: unknown): void => {
    if (key === 'highlightMode') {
      if (value === 'auto' || value === 'mark') out.highlightMode = value;
      else warn(`${source}: ignoring invalid highlightMode`);
      return;
    }
    if (key === 'page') {
      if (typeof value === 'string' && /^\/[^\s]{0,511}$/.test(value)) out.page = value;
      else warn(`${source}: ignoring invalid page`);
      return;
    }
    const def = PUBLIC_VARS.find((d) => d.key === key);
    if (!def) {
      warn(`${source}: ignoring unknown option ${key}`);
      return;
    }
    try {
      (out as unknown as Record<string, ParsedValue>)[key] = coerce(def, value);
    } catch (e) {
      warn(`${source}: ${(e as Error).message}`);
    }
  };
  if (windowConfig && typeof windowConfig === 'object') {
    for (const [k, v] of Object.entries(windowConfig)) apply('JAMNOTATE_CONFIG', k, v);
  }
  if (dataset) {
    const known = [...PUBLIC_VARS.map((d) => d.key as string), 'page', 'highlightMode'];
    for (const key of known) {
      const v = dataset[key];
      if (v !== undefined) apply(`data-${toKebab(key)}`, key, v);
    }
  }
  return out;
}
