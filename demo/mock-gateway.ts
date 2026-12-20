/**
 * Mock gateway for the offline demo and the Playwright tests: the real gateway core (validation, origin
 * checks, issue mapping) running against an in-memory GitHub API. A fixed demo user is "signed in".
 */
import { createGateway, type Gateway } from '../gateway/core/gateway';
import { serializeIssueBody, issueTitle, pageLabel } from '../shared/issue-format';
import { MockGitHub } from '../test/support/mock-github';

export interface MockGatewayOptions {
  autocloseOrphaned?: boolean;
  seed?: boolean;
}

export interface MockGateway {
  handle(request: Request): Promise<Response>;
  reset(options?: MockGatewayOptions): void;
  readonly github: MockGitHub;
}

const DEMO_USER = { name: 'Demo User', email: 'demo@example.test' };
const quiet = { info: () => {}, warn: () => {}, error: (m: string, f?: unknown) => console.error(m, f) };

function seed(gh: MockGitHub): void {
  const page = '/';
  const labels = [{ name: 'jamnotate' }, { name: pageLabel('jamnotate', page) }];
  const anchor = {
    exact: 'counts the gulls on the pier',
    prefix: 'at seven. The captain ',
    suffix: ' and writes the number in a sma',
  };
  gh.addIssue({
    title: issueTitle(anchor.exact, page),
    body: serializeIssueBody('Is it every gull, or only the ones *standing* on the pier?', {
      page,
      anchor,
      author: { name: 'Mia Sample', email: 'mia@example.test' },
    }),
    labels,
  });
}

export function createMockGateway(options: MockGatewayOptions = {}): MockGateway {
  const github = new MockGitHub();
  let gateway: Gateway;
  const build = (opts: MockGatewayOptions): void => {
    github.reset();
    if (opts.seed) seed(github);
    gateway = createGateway(
      {
        repo: { owner: github.owner, name: github.repo },
        label: 'jamnotate',
        githubToken: github.token,
        autocloseOrphaned: opts.autocloseOrphaned ?? false,
        allowedOrigins: [],
        rateLimitPerMinute: 1000,
        notifyExcerpt: false,
      },
      { identity: { verify: async () => DEMO_USER }, fetch: github.fetch, log: quiet },
    );
  };
  build(options);
  return {
    github,
    handle: (request) => gateway.handle(request),
    reset: (opts = {}) => build(opts),
  };
}
