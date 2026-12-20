import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../../src/i18n';
import { en } from '../../src/i18n/en';
import { hu } from '../../src/i18n/hu';

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sourceFiles(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : [],
  );
}

describe('i18n catalogues', () => {
  it('have the same keys and no empty strings', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(hu).sort());
    for (const cat of [hu, en]) for (const v of Object.values(cat)) expect(v.trim()).not.toBe('');
  });

  it('use the same placeholders in both locales', () => {
    for (const k of Object.keys(hu) as (keyof typeof hu)[]) {
      const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
      expect(ph(en[k]), k).toEqual(ph(hu[k]));
    }
  });

  it('define every key used in the UI code', () => {
    const used = new Set<string>();
    for (const f of sourceFiles('src')) {
      const code = readFileSync(f, 'utf8');
      for (const m of code.matchAll(/\b(?:t|plural)\(\s*'([a-zA-Z.]+)'/g)) used.add(m[1]!);
      for (const m of code.matchAll(/'((?:error|panel|thread|composer|toggle|bubble)\.[a-zA-Z.]+)'/g))
        used.add(m[1]!);
    }
    expect(used.size).toBeGreaterThan(5);
    for (const key of used) {
      const ok = key in hu || (`${key}.one` in hu && `${key}.other` in hu);
      expect(ok, `missing key ${key}`).toBe(true);
    }
  });
});

describe('createI18n', () => {
  it('interpolates and pluralises', () => {
    const e = createI18n('en');
    expect(e.plural('toggle.count', 1)).toBe('1 open thread');
    expect(e.plural('toggle.count', 3)).toBe('3 open threads');
    expect(createI18n('hu').plural('toggle.count', 3)).toBe('3 nyitott szál');
    expect(e.t('thread.pin', { n: 2, author: 'Ada' })).toBe('Thread 2: Ada');
  });

  it('formats relative and absolute times', () => {
    const now = Date.parse('2026-03-10T12:00:00Z');
    expect(createI18n('en').time('2026-03-10T11:55:00Z', now)).toBe('5 minutes ago');
    expect(createI18n('hu').time('2026-03-10T11:55:00Z', now)).toBe('5 perccel ezelőtt');
    expect(createI18n('en').time('2026-01-01T00:00:00Z', now)).toMatch(/2026/);
    expect(createI18n('en').time('not a date', now)).toBe('');
  });
});
