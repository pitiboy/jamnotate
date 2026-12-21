import { describe, expect, it } from 'vitest';
import {
  CONFIG_VARS,
  ConfigError,
  getVar,
  parseValue,
  readGatewayConfig,
  readPublicConfig,
} from '../../shared/config-schema';

describe('config schema', () => {
  it('has unique names with the JAMNOTATE_ prefix and keys only on public vars', () => {
    const names = CONFIG_VARS.map((d) => d.name);
    expect(new Set(names).size).toBe(names.length);
    for (const d of CONFIG_VARS) {
      expect(d.name).toMatch(/^JAMNOTATE_[A-Z0-9_]+$/);
      expect(Boolean(d.key)).toBe(d.kind === 'public');
      if (d.kind === 'public') expect(d.default).toBeDefined();
    }
  });

  it('contains the initial set from issue #4', () => {
    for (const name of [
      'JAMNOTATE_GATEWAY_URL',
      'JAMNOTATE_LOCALE',
      'JAMNOTATE_POSITION',
      'JAMNOTATE_REPO',
      'JAMNOTATE_LABEL',
      'JAMNOTATE_AUTOCLOSE_ORPHANED',
      'JAMNOTATE_GITHUB_TOKEN',
      'JAMNOTATE_ACCESS_TEAM_DOMAIN',
      'JAMNOTATE_ACCESS_AUD',
      'JAMNOTATE_TELEGRAM_BOT_TOKEN',
      'JAMNOTATE_TELEGRAM_CHAT_ID',
      'JAMNOTATE_NTFY_URL',
      'JAMNOTATE_NTFY_TOPIC',
      'JAMNOTATE_EMAIL_API_KEY',
    ]) {
      expect(() => getVar(name)).not.toThrow();
    }
  });

  it('marks tokens and keys as secret', () => {
    for (const d of CONFIG_VARS) {
      if (/TOKEN|API_KEY/.test(d.name)) expect(d.kind).toBe('secret');
    }
  });
});

describe('parseValue', () => {
  it('parses booleans', () => {
    const d = getVar('JAMNOTATE_AUTOCLOSE_ORPHANED');
    expect(parseValue(d, 'true')).toBe(true);
    expect(parseValue(d, 'FALSE')).toBe(false);
    expect(() => parseValue(d, 'maybe')).toThrow(ConfigError);
  });

  it('validates enums', () => {
    const d = getVar('JAMNOTATE_LOCALE');
    expect(parseValue(d, 'en')).toBe('en');
    expect(() => parseValue(d, 'de')).toThrow(/one of hu, en/);
  });

  it('accepts same-origin paths and https URLs for the gateway', () => {
    const d = getVar('JAMNOTATE_GATEWAY_URL');
    expect(parseValue(d, '/api/jamnotate/')).toBe('/api/jamnotate');
    expect(parseValue(d, 'https://example.org/api')).toBe('https://example.org/api');
    expect(parseValue(d, 'http://localhost:4173/api')).toBe('http://localhost:4173/api');
    expect(() => parseValue(d, 'http://example.org/api')).toThrow(ConfigError);
    expect(() => parseValue(d, '//evil.example/api')).toThrow(ConfigError);
    expect(() => parseValue(d, 'javascript:alert(1)')).toThrow(ConfigError);
    expect(() => parseValue(d, 'https://user:pw@example.org')).toThrow(ConfigError);
  });

  it('validates repo, label, integers and lists', () => {
    expect(parseValue(getVar('JAMNOTATE_REPO'), 'acme/site-comments')).toBe('acme/site-comments');
    expect(() => parseValue(getVar('JAMNOTATE_REPO'), 'acme')).toThrow(ConfigError);
    expect(() => parseValue(getVar('JAMNOTATE_LABEL'), 'Has Space')).toThrow(ConfigError);
    expect(parseValue(getVar('JAMNOTATE_RATE_LIMIT_PER_MINUTE'), '25')).toBe(25);
    expect(() => parseValue(getVar('JAMNOTATE_RATE_LIMIT_PER_MINUTE'), '-1')).toThrow(ConfigError);
    expect(parseValue(getVar('JAMNOTATE_EMAIL_TO'), ' a@x.test , b@x.test,')).toEqual([
      'a@x.test',
      'b@x.test',
    ]);
  });
});

describe('readPublicConfig', () => {
  it('uses defaults', () => {
    expect(readPublicConfig({})).toEqual({
      gatewayUrl: '/api/jamnotate',
      locale: 'hu',
      position: 'bottom-right',
      theme: 'auto',
      autocloseOrphaned: false,
    });
  });

  it('reads env and ignores non-public variables', () => {
    const cfg = readPublicConfig({
      JAMNOTATE_LOCALE: 'en',
      JAMNOTATE_AUTOCLOSE_ORPHANED: 'true',
      JAMNOTATE_GITHUB_TOKEN: 'fake-token',
      JAMNOTATE_REPO: 'acme/private',
    });
    expect(cfg.locale).toBe('en');
    expect(cfg.autocloseOrphaned).toBe(true);
    expect(JSON.stringify(cfg)).not.toContain('fake-token');
    expect(JSON.stringify(cfg)).not.toContain('acme/private');
  });

  it('fails on invalid values (the build fails)', () => {
    expect(() => readPublicConfig({ JAMNOTATE_POSITION: 'middle' })).toThrow(ConfigError);
  });
});

describe('readGatewayConfig', () => {
  const env = { JAMNOTATE_REPO: 'acme/site-comments', JAMNOTATE_GITHUB_TOKEN: 'fake-token-123' };

  it('reads required and default values', () => {
    const cfg = readGatewayConfig(env);
    expect(cfg.repo).toEqual({ owner: 'acme', name: 'site-comments' });
    expect(cfg.label).toBe('jamnotate');
    expect(cfg.rateLimitPerMinute).toBe(10);
    expect(cfg.allowedOrigins).toEqual([]);
    expect(cfg.autocloseOrphaned).toBe(false);
    expect(cfg.notifyExcerpt).toBe(false);
  });

  it('fails on missing required variables', () => {
    expect(() => readGatewayConfig({ JAMNOTATE_REPO: 'acme/x' })).toThrow(/JAMNOTATE_GITHUB_TOKEN: missing/);
    expect(() => readGatewayConfig({ JAMNOTATE_GITHUB_TOKEN: 'x' })).toThrow(/JAMNOTATE_REPO: missing/);
  });

  it('refuses to turn the rate limit off', () => {
    expect(() => readGatewayConfig({ ...env, JAMNOTATE_RATE_LIMIT_PER_MINUTE: '0' })).toThrow(/at least 1/);
  });

  it('treats empty strings as unset', () => {
    expect(() => readGatewayConfig({ ...env, JAMNOTATE_GITHUB_TOKEN: '  ' })).toThrow(/missing/);
  });
});
