import type { GatewayEvent } from '../../gateway/core/gateway';

const LONG = 'This is a made-up comment that goes on and on. '.repeat(10);

export const event = (over: Partial<GatewayEvent> = {}): GatewayEvent => ({
  type: 'thread.created',
  thread: {
    id: 7,
    page: '/guide/intro',
    anchor: {
      exact: 'the ferry leaves the quiet harbour at seven every single morning of the year, rain or shine',
      prefix: '',
      suffix: '',
    },
    body: LONG,
    author: { name: 'Ada' },
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    state: 'open',
    replyCount: 0,
  },
  actor: { name: 'Ada', email: 'ada@example.test' },
  issueUrl: 'https://github.com/acme/comments/issues/7',
  ...over,
});
