/**
 * Cloudflare Access identity: verifies the `Cf-Access-Jwt-Assertion` JWT (RS256 signature against the team
 * JWKS, `aud`, `iss`, `exp`/`nbf`) and derives the user's name and e-mail.
 */
import { createRemoteJWKSet, customFetch, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import type { Author } from '../../shared/types';
import type { IdentityVerifier, Logger } from '../core/gateway';

export const ACCESS_HEADER = 'cf-access-jwt-assertion';
const MAX_JWT_LENGTH = 8192;

export interface AccessOptions {
  /** e.g. https://acme.cloudflareaccess.com (the issuer). */
  teamDomain: string;
  /** Application Audience (AUD) tag. */
  audience: string;
  /** Key source; defaults to the remote team JWKS (cached by jose). */
  jwks?: JWTVerifyGetKey;
  /** fetch used for the remote JWKS (tests). */
  fetch?: typeof fetch;
  clockToleranceSeconds?: number;
  log?: Pick<Logger, 'info'>;
}

export function normaliseTeamDomain(domain: string): string {
  const d = domain.trim().replace(/\/+$/, '');
  return d.startsWith('https://') ? d : `https://${d.replace(/^http:\/\//, '')}`;
}

function displayName(payload: Record<string, unknown>, email: string): string {
  const raw = typeof payload.name === 'string' && payload.name.trim() ? payload.name : email.split('@')[0];
  // eslint-disable-next-line no-control-regex
  return (raw ?? 'user').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 100);
}

export function createAccessVerifier(opts: AccessOptions): IdentityVerifier {
  const issuer = normaliseTeamDomain(opts.teamDomain);
  const jwks =
    opts.jwks ??
    createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`), {
      ...(opts.fetch ? { [customFetch]: opts.fetch } : {}),
      cacheMaxAge: 10 * 60 * 1000,
      cooldownDuration: 30 * 1000,
    });
  return {
    async verify(request: Request): Promise<Author | null> {
      const token = request.headers.get(ACCESS_HEADER);
      if (!token || token.length > MAX_JWT_LENGTH) return null;
      try {
        const { payload } = await jwtVerify(token, jwks, {
          issuer,
          audience: opts.audience,
          algorithms: ['RS256'],
          clockTolerance: opts.clockToleranceSeconds ?? 60,
          requiredClaims: ['exp', 'iat'],
        });
        const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
        if (!email || email.length > 320 || !email.includes('@')) return null;
        return { name: displayName(payload as Record<string, unknown>, email), email };
      } catch (e) {
        // Do not log the token. The error class is enough to debug (expired, wrong audience, ...).
        opts.log?.info('access jwt rejected', {
          reason: e instanceof errors.JOSEError ? e.code : 'unknown',
        });
        return null;
      }
    },
  };
}
