/**
 * Mock gateway for the offline demo and the Playwright tests.
 * It answers the gateway API with a fixed demo user; it is replaced by the real gateway core running
 * against an in-memory GitHub API once the core exists.
 */
export interface MockGateway {
  handle(request: Request): Promise<Response>;
  reset(): void;
}

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export function createMockGateway(): MockGateway {
  return {
    async handle(request) {
      const path = new URL(request.url).pathname.replace(/^\/api\/jamnotate/, '') || '/';
      if (request.method === 'GET' && path === '/me') return json(200, { user: { name: 'Demo User' } });
      return json(404, { error: { code: 'not_found', message: 'Not found' } });
    },
    reset() {},
  };
}
