import { describe, expect, it, vi } from 'vitest';
import { buildConfig, resolveConfig } from '../../src/config';

describe('resolveConfig precedence', () => {
  const base = buildConfig();

  it('returns build defaults without overrides', () => {
    expect(resolveConfig(base, undefined, undefined)).toEqual(base);
  });

  it('applies window config over build defaults, and data-* over window config', () => {
    const warn = vi.fn();
    const cfg = resolveConfig(
      base,
      { locale: 'en', position: 'top-left', theme: 'dark' },
      { position: 'bottom-left', gatewayUrl: '/x/api' },
      warn,
    );
    expect(cfg.locale).toBe('en');
    expect(cfg.theme).toBe('dark');
    expect(cfg.position).toBe('bottom-left');
    expect(cfg.gatewayUrl).toBe('/x/api');
    expect(warn).not.toHaveBeenCalled();
  });

  it('accepts booleans and strings for boolean options', () => {
    expect(resolveConfig(base, { autocloseOrphaned: true }, null, vi.fn()).autocloseOrphaned).toBe(true);
    expect(resolveConfig(base, null, { autocloseOrphaned: 'true' }, vi.fn()).autocloseOrphaned).toBe(true);
  });

  it('ignores unknown keys, server keys and invalid values with a warning', () => {
    const warn = vi.fn();
    const cfg = resolveConfig(
      base,
      { repo: 'acme/x', githubToken: 'nope', locale: 'xx', gatewayUrl: 'javascript:alert(1)' },
      null,
      warn,
    );
    expect(cfg).toEqual(base);
    expect(warn).toHaveBeenCalledTimes(4);
    expect(JSON.stringify(cfg)).not.toContain('nope');
  });

  it('accepts a page override only when it is a path', () => {
    expect(resolveConfig(base, { page: '/a/b' }, null, vi.fn()).page).toBe('/a/b');
    expect(resolveConfig(base, { page: 'https://x' }, null, vi.fn()).page).toBeUndefined();
  });
});
