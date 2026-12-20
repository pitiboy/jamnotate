/**
 * Offline demo server: serves the demo pages and the built bundle, and answers /api/jamnotate/* with a mock
 * gateway. No network, accounts or tokens needed.
 *
 *   npm run demo            # build + serve on http://localhost:4173
 *   PORT=5000 npm run demo:serve
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve } from 'node:path';
import { createMockGateway } from './mock-gateway';

const ROOT = resolve(import.meta.dirname, '..');
const PORT = Number(process.env.PORT ?? 4173);
const HOST = process.env.HOST ?? '127.0.0.1';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const gateway = createMockGateway({
  seed: process.env.DEMO_SEED !== '0',
  autocloseOrphaned: process.env.JAMNOTATE_AUTOCLOSE_ORPHANED === 'true',
});

async function toRequest(req: IncomingMessage): Promise<Request> {
  const url = `http://${req.headers.host ?? `${HOST}:${PORT}`}${req.url ?? '/'}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === 'string') headers.set(k, v);
  }
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = chunks.length > 0 ? Buffer.concat(chunks) : undefined;
  return new Request(url, { method: req.method ?? 'GET', headers, ...(body ? { body } : {}) });
}

async function send(res: ServerResponse, response: Response): Promise<void> {
  res.statusCode = response.status;
  response.headers.forEach((v, k) => res.setHeader(k, v));
  res.end(Buffer.from(await response.arrayBuffer()));
}

/** Map a URL path to a file under demo/ or dist/ (bundle), refusing path traversal. */
function staticPath(pathname: string): string | null {
  if (pathname.startsWith('/dist/')) {
    const p = normalize(join(ROOT, pathname));
    return p.startsWith(join(ROOT, 'dist')) ? p : null;
  }
  let rel = pathname === '/' ? '/index.html' : pathname;
  // SPA demo: any /spa/... path serves the SPA shell.
  if (rel === '/spa' || rel.startsWith('/spa/')) rel = '/spa.html';
  if (!extname(rel)) rel = `${rel}.html`;
  const p = normalize(join(ROOT, 'demo', rel));
  return p.startsWith(join(ROOT, 'demo')) ? p : null;
}

const server = createServer((req, res) => {
  void (async () => {
    try {
      const url = new URL(req.url ?? '/', 'http://localhost');
      if (url.pathname.startsWith('/api/jamnotate')) {
        await send(res, await gateway.handle(await toRequest(req)));
        return;
      }
      if (url.pathname === '/__reset' && req.method === 'POST') {
        // Test hook: reset the in-memory repository (optionally seeded / with orphan auto-close).
        gateway.reset({
          seed: url.searchParams.get('seed') === '1',
          autocloseOrphaned: url.searchParams.get('autoclose') === '1',
        });
        res.statusCode = 204;
        res.end();
        return;
      }
      const file = staticPath(url.pathname);
      if (!file) {
        res.statusCode = 404;
        res.end('not found');
        return;
      }
      const data = await readFile(file);
      res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-store');
      res.end(data);
    } catch {
      res.statusCode = 404;
      res.end('not found');
    }
  })();
});

server.listen(PORT, HOST, () => {
  console.log(`jamnotate demo: http://${HOST === '127.0.0.1' ? 'localhost' : HOST}:${PORT}/`);
});
