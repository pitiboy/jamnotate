import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONFIG_VARS } from '../../shared/config-schema';
import { bundleToString } from '../../scripts/bundle';
import { findLeaks } from '../../scripts/check-bundle';
import { renderTable, updateDoc } from '../../scripts/gen-config-docs';

describe('secret leak', () => {
  it('never inlines server or secret variables into the bundle', async () => {
    const env: Record<string, string> = {};
    for (const d of CONFIG_VARS) {
      if (d.kind !== 'public') env[d.name] = `canary-${d.name.toLowerCase()}-7f3a9c`;
    }
    env.JAMNOTATE_REPO = 'canaryowner/canary-private-repo';
    env.JAMNOTATE_SITE_URL = 'https://canary-site.example';
    env.JAMNOTATE_NTFY_URL = 'https://canary-ntfy.example';
    env.JAMNOTATE_EMAIL_API_URL = 'https://canary-mail.example';
    env.JAMNOTATE_ACCESS_TEAM_DOMAIN = 'https://canary-team.cloudflareaccess.com';
    env.JAMNOTATE_LABEL = 'canarylabel';
    env.JAMNOTATE_RATE_LIMIT_PER_MINUTE = '987654';
    env.JAMNOTATE_EMAIL_PROVIDER = 'mailgun';
    env.JAMNOTATE_LOCALE = 'en';
    const code = await bundleToString(env);
    const leaks = findLeaks(code, env).filter((n) => n !== 'JAMNOTATE_EMAIL_PROVIDER');
    expect(leaks).toEqual([]);
    expect(code).not.toContain('canary');
    expect(code).not.toContain('987654');
  });

  it('bakes public variables in', async () => {
    const code = await bundleToString({ JAMNOTATE_GATEWAY_URL: '/baked/api/path' });
    expect(code).toContain('/baked/api/path');
  });

  it('detects a leaked value', () => {
    expect(findLeaks('x="tok-123456"', { JAMNOTATE_GITHUB_TOKEN: 'tok-123456' })).toEqual([
      'JAMNOTATE_GITHUB_TOKEN',
    ]);
  });
});

describe('docs/configuration.md', () => {
  it('lists every variable and is up to date (run npm run docs:config)', async () => {
    const doc = readFileSync('docs/configuration.md', 'utf8');
    expect(await updateDoc(doc)).toBe(doc);
    for (const d of CONFIG_VARS) expect(renderTable()).toContain(d.name);
  });
});
