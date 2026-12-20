import { createGateway, type GatewayEvent, type Logger } from '../../gateway/core/gateway';
import type { GatewayConfig } from '../../shared/config-schema';
import type { Author } from '../../shared/types';
import { MockGitHub } from './mock-github';

export const ORIGIN = 'https://site.example';
export const USER: Author = { name: 'Ada Example', email: 'ada@example.test' };

export function testConfig(over: Partial<GatewayConfig> = {}): GatewayConfig {
  return {
    repo: { owner: 'acme', name: 'comments' },
    label: 'jamnotate',
    githubToken: 'test-token-not-real',
    autocloseOrphaned: false,
    allowedOrigins: [],
    rateLimitPerMinute: 10,
    notifyExcerpt: false,
    ...over,
  };
}

export interface Harness {
  gh: MockGitHub;
  events: GatewayEvent[];
  logs: { level: string; msg: string; fields?: Record<string, unknown> }[];
  call(method: string, path: string, body?: unknown, headers?: Record<string, string>): Promise<Response>;
  setUser(u: Author | null): void;
  gateway: ReturnType<typeof createGateway>;
}

export function harness(over: Partial<GatewayConfig> = {}, onEvent?: (e: GatewayEvent) => void): Harness {
  const gh = new MockGitHub();
  const events: GatewayEvent[] = [];
  const logs: Harness['logs'] = [];
  let user: Author | null = USER;
  const log: Logger = {
    info: (msg, fields) => logs.push({ level: 'info', msg, ...(fields ? { fields } : {}) }),
    warn: (msg, fields) => logs.push({ level: 'warn', msg, ...(fields ? { fields } : {}) }),
    error: (msg, fields) => logs.push({ level: 'error', msg, ...(fields ? { fields } : {}) }),
  };
  const gateway = createGateway(testConfig(over), {
    identity: { verify: async () => user },
    fetch: gh.fetch,
    log,
    onEvent: (e) => {
      events.push(e);
      onEvent?.(e);
    },
  });
  return {
    gh,
    events,
    logs,
    gateway,
    setUser: (u) => (user = u),
    call: (method, path, body = method === 'POST' ? {} : undefined, headers = {}) =>
      gateway.handle(
        new Request(`${ORIGIN}/api/jamnotate${path}`, {
          method,
          headers: {
            ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
            ...(method !== 'GET' ? { origin: ORIGIN } : {}),
            ...headers,
          },
          ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
        }),
      ),
  };
}

export const sampleThread = {
  page: '/guide/intro',
  anchor: { exact: 'the ferry leaves at seven', prefix: 'Every morning ', suffix: '. The captain' },
  body: 'Should this say eight?',
};
