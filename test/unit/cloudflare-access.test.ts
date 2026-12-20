import { exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import { beforeAll, describe, expect, it } from 'vitest';
import { createAccessVerifier } from '../../gateway/cloudflare/access';
import { createPagesHandler } from '../../gateway/cloudflare/index';
import { MockGitHub } from '../support/mock-github';

const TEAM = 'https://acme.cloudflareaccess.com';
const AUD = 'test-aud-0123456789';
let privateKey: CryptoKey;
let otherKey: CryptoKey;
let jwks: { keys: JWK[] };
let jwksRequests = 0;

const jwksFetch = (async (input: string | URL | Request) => {
  jwksRequests++;
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url !== `${TEAM}/cdn-cgi/access/certs`) return new Response('not found', { status: 404 });
  return new Response(JSON.stringify(jwks), { headers: { 'content-type': 'application/json' } });
}) as typeof fetch;

beforeAll(async () => {
  const pair = await generateKeyPair('RS256', { extractable: true });
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair('RS256')).privateKey;
  jwks = { keys: [{ ...(await exportJWK(pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }] };
});

interface TokenOpts {
  aud?: string;
  iss?: string;
  exp?: number | string;
  key?: CryptoKey;
  email?: string | null;
  name?: string;
  kid?: string;
}

async function token(o: TokenOpts = {}): Promise<string> {
  const claims: Record<string, unknown> = {};
  if (o.email !== null) claims.email = o.email ?? 'Ada@Example.test';
  if (o.name) claims.name = o.name;
  return new SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: o.kid ?? 'k1' })
    .setIssuer(o.iss ?? TEAM)
    .setAudience(o.aud ?? AUD)
    .setIssuedAt()
    .setExpirationTime(o.exp ?? '5m')
    .sign(o.key ?? privateKey);
}

const req = (jwt?: string): Request =>
  new Request('https://site.example/api/jamnotate/me', {
    headers: jwt ? { 'cf-access-jwt-assertion': jwt } : {},
  });

describe('Cloudflare Access JWT verification', () => {
  const verifier = () =>
    createAccessVerifier({ teamDomain: 'acme.cloudflareaccess.com/', audience: AUD, fetch: jwksFetch });

  it('accepts a valid token and derives the user', async () => {
    expect(await verifier().verify(req(await token()))).toEqual({ name: 'ada', email: 'ada@example.test' });
    expect(await verifier().verify(req(await token({ name: 'Ada Example' })))).toEqual({
      name: 'Ada Example',
      email: 'ada@example.test',
    });
  });

  it('rejects a missing token', async () => {
    expect(await verifier().verify(req())).toBeNull();
  });

  it('rejects an expired token', async () => {
    const past = Math.floor(Date.now() / 1000) - 3600;
    expect(await verifier().verify(req(await token({ exp: past })))).toBeNull();
  });

  it('rejects a wrong audience', async () => {
    expect(await verifier().verify(req(await token({ aud: 'other-app' })))).toBeNull();
  });

  it('rejects a wrong issuer', async () => {
    expect(
      await verifier().verify(req(await token({ iss: 'https://evil.cloudflareaccess.com' }))),
    ).toBeNull();
  });

  it('rejects a token signed with another key', async () => {
    expect(await verifier().verify(req(await token({ key: otherKey })))).toBeNull();
  });

  it('rejects a tampered payload', async () => {
    const [h, p, s] = (await token()).split('.');
    const payload = JSON.parse(Buffer.from(p!, 'base64url').toString()) as Record<string, unknown>;
    payload.email = 'admin@example.test';
    const forged = `${h}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${s}`;
    expect(await verifier().verify(req(forged))).toBeNull();
  });

  it('rejects alg=none and HS256 tokens', async () => {
    const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const exp = Math.floor(Date.now() / 1000) + 300;
    const none = `${enc({ alg: 'none' })}.${enc({ iss: TEAM, aud: AUD, exp, email: 'a@b.test' })}.`;
    expect(await verifier().verify(req(none))).toBeNull();
    const hs = `${enc({ alg: 'HS256', kid: 'k1' })}.${enc({ iss: TEAM, aud: AUD, exp, email: 'a@b.test' })}.xxx`;
    expect(await verifier().verify(req(hs))).toBeNull();
  });

  it('rejects a token that is not valid yet (nbf) and one without iat', async () => {
    const future = Math.floor(Date.now() / 1000) + 3600;
    const nbf = await new SignJWT({ email: 'a@b.test' })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(TEAM)
      .setAudience(AUD)
      .setIssuedAt()
      .setNotBefore(future)
      .setExpirationTime(future + 600)
      .sign(privateKey);
    expect(await verifier().verify(req(nbf))).toBeNull();
    const noIat = await new SignJWT({ email: 'a@b.test' })
      .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
      .setIssuer(TEAM)
      .setAudience(AUD)
      .setExpirationTime('5m')
      .sign(privateKey);
    expect(await verifier().verify(req(noIat))).toBeNull();
  });

  it('rejects tokens without an e-mail and oversized tokens', async () => {
    expect(await verifier().verify(req(await token({ email: null })))).toBeNull();
    expect(await verifier().verify(req('x'.repeat(9000)))).toBeNull();
  });

  it('fetches the JWKS from the team domain and caches it', async () => {
    const v = verifier();
    jwksRequests = 0;
    await v.verify(req(await token()));
    await v.verify(req(await token()));
    expect(jwksRequests).toBe(1);
  });
});

describe('Pages Function adapter', () => {
  const env = {
    JAMNOTATE_REPO: 'acme/comments',
    JAMNOTATE_GITHUB_TOKEN: 'test-token-not-real',
    JAMNOTATE_ACCESS_TEAM_DOMAIN: TEAM,
    JAMNOTATE_ACCESS_AUD: AUD,
  };

  function ctx(request: Request, e: Record<string, string> = env) {
    const waits: Promise<unknown>[] = [];
    return { request, env: e, waitUntil: (p: Promise<unknown>) => waits.push(p), waits };
  }

  it('serves authenticated requests end to end', async () => {
    const gh = new MockGitHub();
    const handler = createPagesHandler({ fetch: gh.fetch, access: { fetch: jwksFetch }, log: silent });
    const res = await handler(ctx(req(await token())));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ user: { name: 'ada' } });
  });

  it('rejects unauthenticated calls with 401', async () => {
    const handler = createPagesHandler({ access: { fetch: jwksFetch }, log: silent });
    const res = await handler(ctx(req()));
    expect(res.status).toBe(401);
    const expired = await handler(ctx(req(await token({ exp: Math.floor(Date.now() / 1000) - 3600 }))));
    expect(expired.status).toBe(401);
  });

  it('fails closed when Access is not configured', async () => {
    const handler = createPagesHandler({ log: silent });
    const res = await handler(ctx(req(await token()), { ...env, JAMNOTATE_ACCESS_AUD: '' }));
    expect(res.status).toBe(500);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe('not_configured');
  });
});

const silent = { info: () => {}, warn: () => {}, error: () => {} };
