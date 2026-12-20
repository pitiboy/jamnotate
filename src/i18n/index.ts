import type { Locale } from '../../shared/config-core';
import { en } from './en';
import { hu, type MessageKey } from './hu';

export type { MessageKey } from './hu';

const CATALOGUES: Record<Locale, Record<MessageKey, string>> = { hu, en };

/** Keys that have `.one` / `.other` plural forms. */
type PluralBase<K> = K extends `${infer B}.other` ? B : never;
export type PluralKey = PluralBase<MessageKey>;

export interface I18n {
  readonly locale: Locale;
  t(key: MessageKey, params?: Record<string, string | number>): string;
  plural(key: PluralKey, n: number): string;
  /** Relative time like "5 perccel ezelőtt" / "5 minutes ago", absolute date after a week. */
  time(iso: string, now?: number): string;
}

function interpolate(s: string, params?: Record<string, string | number>): string {
  return params ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in params ? String(params[k]) : m)) : s;
}

export function createI18n(locale: Locale): I18n {
  const cat = CATALOGUES[locale] ?? hu;
  const rules = new Intl.PluralRules(locale);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  const dtf = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric' });
  const t = (key: MessageKey, params?: Record<string, string | number>): string =>
    interpolate(cat[key] ?? hu[key] ?? key, params);
  return {
    locale,
    t,
    plural: (key, n) => {
      const form = rules.select(n) === 'one' ? 'one' : 'other';
      return t(`${key}.${form}` as MessageKey, { n: new Intl.NumberFormat(locale).format(n) });
    },
    time: (iso, now = Date.now()) => {
      const then = Date.parse(iso);
      if (Number.isNaN(then)) return '';
      const sec = Math.round((then - now) / 1000);
      const abs = Math.abs(sec);
      if (abs < 60) return rtf.format(sec, 'second');
      if (abs < 3600) return rtf.format(Math.round(sec / 60), 'minute');
      if (abs < 86400) return rtf.format(Math.round(sec / 3600), 'hour');
      if (abs < 7 * 86400) return rtf.format(Math.round(sec / 86400), 'day');
      return dtf.format(then);
    },
  };
}
