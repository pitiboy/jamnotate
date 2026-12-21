/**
 * E-mail adapter: one HTTP API call per event, provider-agnostic (Resend-style JSON or Mailgun-style form),
 * plain-text body, recipients from env.
 */
import { ConfigError, readVar, type EmailProvider, type Env } from '../shared/config-schema';
import { post, type NotifierAdapter, type Notification } from './types';

// Address or "Name <address>", conservative.
const ADDR = '[^\\s<>@,;]{1,64}@[A-Za-z0-9.-]{1,253}\\.[A-Za-z]{2,}';
const ADDRESS_RE = new RegExp(`^(?:[^<>\\r\\n@]{0,100}<${ADDR}>|${ADDR})$`);
const MAX_RECIPIENTS = 20;

export function emailText(n: Notification): string {
  const lines = [n.title, ''];
  if (n.quote) lines.push(`„${n.quote}”`, '');
  if (n.excerpt) lines.push(n.excerpt, '');
  if (n.pageUrl) lines.push(`Page: ${n.pageUrl}`);
  lines.push(`Issue: ${n.issueUrl}`, '', '-- ', 'jamnotate');
  return lines.join('\n');
}

/** Subject without line breaks (header injection is impossible over JSON/form APIs, but keep it clean). */
const subject = (n: Notification): string => `[jamnotate] ${n.title}`.replace(/[\r\n]+/g, ' ').slice(0, 200);

function domainOf(from: string): string {
  const m = /@([A-Za-z0-9.-]+)>?\s*$/.exec(from);
  if (!m?.[1]) throw new ConfigError('JAMNOTATE_EMAIL_FROM', 'cannot derive the sending domain');
  return m[1];
}

export function emailFromEnv(env: Env): NotifierAdapter | null {
  const key = readVar(env, 'JAMNOTATE_EMAIL_API_KEY') as string | undefined;
  const from = readVar(env, 'JAMNOTATE_EMAIL_FROM') as string | undefined;
  const to = (readVar(env, 'JAMNOTATE_EMAIL_TO') as readonly string[] | undefined) ?? [];
  if (!key && !from && to.length === 0) return null;
  if (!key || !from || to.length === 0) {
    throw new ConfigError('JAMNOTATE_EMAIL_*', 'API key, sender and recipients are all required');
  }
  if (!ADDRESS_RE.test(from)) throw new ConfigError('JAMNOTATE_EMAIL_FROM', 'invalid address');
  if (to.length > MAX_RECIPIENTS)
    throw new ConfigError('JAMNOTATE_EMAIL_TO', `at most ${MAX_RECIPIENTS} recipients`);
  for (const r of to) if (!ADDRESS_RE.test(r)) throw new ConfigError('JAMNOTATE_EMAIL_TO', 'invalid address');
  const provider = readVar(env, 'JAMNOTATE_EMAIL_PROVIDER') as EmailProvider;
  const apiUrl = readVar(env, 'JAMNOTATE_EMAIL_API_URL') as string | undefined;

  if (provider === 'mailgun') {
    const url = apiUrl ?? `https://api.mailgun.net/v3/${domainOf(from)}/messages`;
    const auth = `Basic ${btoa(`api:${key}`)}`;
    return {
      name: 'email',
      send: (n, fetchFn) => {
        const form = new URLSearchParams();
        form.set('from', from);
        for (const r of to) form.append('to', r);
        form.set('subject', subject(n));
        form.set('text', emailText(n));
        return post('email', fetchFn, url, {
          headers: { authorization: auth, 'content-type': 'application/x-www-form-urlencoded' },
          body: form.toString(),
        });
      },
    };
  }
  const url = apiUrl ?? 'https://api.resend.com/emails';
  return {
    name: 'email',
    send: (n, fetchFn) =>
      post('email', fetchFn, url, {
        headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from, to: [...to], subject: subject(n), text: emailText(n) }),
      }),
  };
}
