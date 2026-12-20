import { createApi } from './api/client';
import { buildConfig, resolveConfig, type RuntimeConfig } from './config';
import { createI18n } from './i18n';
import { App } from './ui/app';
import { VERSION } from './version';

export interface JamNotateApi {
  readonly version: string;
  /** The effective configuration (build defaults merged with runtime overrides). */
  readonly config: RuntimeConfig;
  /** Start the UI (done automatically unless the script tag has `data-autoinit="false"`). */
  init(): void;
  /** Remove the UI and restore the page. */
  destroy(): void;
  /** Tell jamnotate that the SPA showed another page (optional `page` id; default from the URL). */
  navigate(page?: string): void;
}

const script = typeof document !== 'undefined' ? document.currentScript : null;
const dataset = script instanceof HTMLScriptElement ? script.dataset : null;
const windowConfig =
  typeof window !== 'undefined'
    ? (window as unknown as { JAMNOTATE_CONFIG?: Record<string, unknown> }).JAMNOTATE_CONFIG
    : undefined;
const config = resolveConfig(buildConfig(), windowConfig, dataset);

let app: App | null = null;

export const JamNotate: JamNotateApi = {
  version: VERSION,
  config,
  init() {
    if (app || typeof document === 'undefined') return;
    app = new App(config, createApi(config.gatewayUrl), createI18n(config.locale));
    app.start();
  },
  destroy() {
    app?.destroy();
    app = null;
  },
  navigate(page) {
    app?.navigate(page);
  },
};

if (typeof window !== 'undefined') {
  const w = window as unknown as { JamNotate?: JamNotateApi };
  if (!w.JamNotate) {
    w.JamNotate = JamNotate;
    if (dataset?.autoinit !== 'false') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => JamNotate.init(), { once: true });
      } else {
        JamNotate.init();
      }
    }
  }
}
