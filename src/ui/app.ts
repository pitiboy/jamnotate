/**
 * The jamnotate UI controller. All UI lives in a shadow root on a host element appended to <html>; with
 * comment mode off, nothing on the host page is changed besides that host element.
 */
import type { RuntimeConfig } from '../config';
import type { Api } from '../api/client';
import type { I18n } from '../i18n';
import type { Thread } from '../../shared/types';
import { ROOT_ATTR } from '../anchoring';
import { pageId } from './page';
import { SHADOW_CSS } from './styles';
import { createToggle, type Toggle } from './toggle';

export const MODE_KEY = 'jamnotate:mode';

function readMode(): boolean {
  try {
    return localStorage.getItem(MODE_KEY) === 'on';
  } catch {
    return false;
  }
}

function writeMode(on: boolean): void {
  try {
    localStorage.setItem(MODE_KEY, on ? 'on' : 'off');
  } catch {
    // Storage may be blocked; the mode then lasts for this page view only.
  }
}

export class App {
  readonly host: HTMLElement;
  readonly root: ShadowRoot;
  private readonly toggle: Toggle;
  private mode = false;
  private page: string;
  threads: Thread[] = [];

  constructor(
    readonly config: RuntimeConfig,
    readonly api: Api,
    readonly i18n: I18n,
  ) {
    this.page = config.page ?? pageId(location.pathname);
    this.host = document.createElement('div');
    this.host.setAttribute(ROOT_ATTR, '');
    for (const [k, v] of Object.entries({
      position: 'absolute',
      top: '0',
      left: '0',
      width: '0',
      height: '0',
      margin: '0',
      padding: '0',
      border: '0',
      'z-index': '2147483000',
      display: 'block',
    })) {
      this.host.style.setProperty(k, v, 'important');
    }
    this.root = this.host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = SHADOW_CSS;
    this.toggle = createToggle(i18n, config.position, () => this.setMode(!this.mode));
    this.root.append(style, this.toggle.element);
  }

  get currentPage(): string {
    return this.page;
  }

  get isOn(): boolean {
    return this.mode;
  }

  start(): void {
    document.documentElement.append(this.host);
    this.setMode(readMode(), false);
    void this.load();
  }

  destroy(): void {
    this.setMode(false, false);
    this.host.remove();
  }

  async load(): Promise<void> {
    try {
      this.threads = await this.api.listThreads(this.page);
    } catch {
      this.threads = [];
    }
    this.refresh();
  }

  setMode(on: boolean, persist = true): void {
    this.mode = on;
    if (persist) writeMode(on);
    this.toggle.setOn(on);
    this.refresh();
  }

  /** Re-render everything that depends on threads and mode. */
  refresh(): void {
    this.toggle.setCount(this.threads.filter((t) => t.state === 'open').length);
  }
}
