import { buildConfig, resolveConfig, type RuntimeConfig } from './config';
import { VERSION } from './version';

export interface JamNotateApi {
  readonly version: string;
  /** The effective configuration (build defaults merged with runtime overrides). */
  readonly config: RuntimeConfig;
}

function currentScriptDataset(): DOMStringMap | null {
  const script = typeof document !== 'undefined' ? document.currentScript : null;
  return script instanceof HTMLScriptElement ? script.dataset : null;
}

const windowConfig =
  typeof window !== 'undefined'
    ? (window as unknown as { JAMNOTATE_CONFIG?: Record<string, unknown> }).JAMNOTATE_CONFIG
    : undefined;

export const JamNotate: JamNotateApi = {
  version: VERSION,
  config: resolveConfig(buildConfig(), windowConfig, currentScriptDataset()),
};

if (typeof window !== 'undefined') {
  (window as unknown as { JamNotate: JamNotateApi }).JamNotate = JamNotate;
}
