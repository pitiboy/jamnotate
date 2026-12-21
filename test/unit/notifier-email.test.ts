import { describe, expect, it } from 'vitest';
import { buildNotification } from '../../notifiers';
import { emailFromEnv, emailText } from '../../notifiers/email';
import { NotifyError } from '../../notifiers/types';
import { event } from '../support/events';
import { mockHttp } from '../support/mock-http';

const base = {
  JAMNOTATE_EMAIL_API_KEY: 're_fake_key_for_tests',
  JAMNOTATE_EMAIL_FROM: 'jamnotate <notify@example.org>',
  JAMNOTATE_EMAIL_TO: 'editor@example.org, author@example.org',
};
const n = () =>
  buildNotification(event(), { locale: 'en', notifyExcerpt: false, siteUrl: 'https://docs.example.org' });

describe('email adapter', () => {
  it('is disabled without env vars and requires key, sender and recipients together', () => {
    expect(emailFromEnv({})).toBeNull();
    expect(() => emailFromEnv({ JAMNOTATE_EMAIL_TO: 'a@example.org' })).toThrow(/all required/);
    expect(() => emailFromEnv({ ...base, JAMNOTATE_EMAIL_TO: 'not-an-address' })).toThrow(/invalid address/);
    expect(() => emailFromEnv({ ...base, JAMNOTATE_EMAIL_FROM: 'x\r\nBcc: a@b.org' })).toThrow();
    expect(() => emailFromEnv({ ...base, JAMNOTATE_EMAIL_FROM: 'user@example.org>' })).toThrow();
  });

  it('sends one Resend-style JSON call by default', async () => {
    const http = mockHttp();
    await emailFromEnv(base)!.send(n(), http.fetch);
    expect(http.calls).toHaveLength(1);
    const c = http.calls[0]!;
    expect(c.url).toBe('https://api.resend.com/emails');
    expect(c.headers.authorization).toBe('Bearer re_fake_key_for_tests');
    const body = JSON.parse(c.body) as { from: string; to: string[]; subject: string; text: string };
    expect(body.to).toEqual(['editor@example.org', 'author@example.org']);
    expect(body.subject).toBe('[jamnotate] New comment by Ada on /guide/intro');
    expect(body.text).toContain('Page: https://docs.example.org/guide/intro#jamnotate-7');
    expect(body.text).toContain('Issue: https://github.com/acme/comments/issues/7');
  });

  it('sends a Mailgun-style form with basic auth, deriving the domain or using the API URL', async () => {
    const http = mockHttp();
    await emailFromEnv({ ...base, JAMNOTATE_EMAIL_PROVIDER: 'mailgun' })!.send(n(), http.fetch);
    const c = http.calls[0]!;
    expect(c.url).toBe('https://api.mailgun.net/v3/example.org/messages');
    expect(c.headers.authorization).toBe(`Basic ${btoa('api:re_fake_key_for_tests')}`);
    const form = new URLSearchParams(c.body);
    expect(form.getAll('to')).toEqual(['editor@example.org', 'author@example.org']);
    expect(form.get('text')).toContain('New comment by Ada');

    const eu = mockHttp();
    await emailFromEnv({
      ...base,
      JAMNOTATE_EMAIL_PROVIDER: 'mailgun',
      JAMNOTATE_EMAIL_API_URL: 'https://api.eu.mailgun.net/v3/mg.example.org/messages',
    })!.send(n(), eu.fetch);
    expect(eu.calls[0]!.url).toBe('https://api.eu.mailgun.net/v3/mg.example.org/messages');
  });

  it('keeps the plain-text body short and without the page quote by default', () => {
    const text = emailText(n());
    expect(text).not.toContain('rain or shine');
    expect(text.length).toBeLessThan(500);
  });

  it('reports errors without the API key', async () => {
    const err = await emailFromEnv(base)!
      .send(n(), mockHttp(422).fetch)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(NotifyError);
    expect(String(err)).not.toContain('re_fake_key');
  });
});
