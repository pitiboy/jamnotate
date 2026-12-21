/** Records outgoing HTTP calls of notification adapters and answers with a fixed status. */
export interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: string;
}

export function mockHttp(status = 200): {
  fetch: (u: string, init?: RequestInit) => Promise<Response>;
  calls: Call[];
} {
  const calls: Call[] = [];
  return {
    calls,
    fetch: async (url, init = {}) => {
      const headers: Record<string, string> = {};
      new Headers(init.headers).forEach((v, k) => (headers[k] = v));
      calls.push({ url, method: init.method ?? 'GET', headers, body: String(init.body ?? '') });
      return new Response(JSON.stringify({ ok: status < 300, description: 'secret upstream detail' }), {
        status,
      });
    },
  };
}
