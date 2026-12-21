/** Telegram Bot API adapter: one `sendMessage` call to the configured chat. */
import { ConfigError, readVar, type Env } from '../shared/config-schema';
import { post, type NotifierAdapter, type Notification } from './types';

const TOKEN_RE = /^\d{3,20}:[A-Za-z0-9_-]{20,100}$/;
const CHAT_RE = /^(-?\d{1,20}|@[A-Za-z0-9_]{4,64})$/;

/** Escape for Telegram's HTML parse mode (only &, < and > are special). */
export function escapeTelegramHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function formatTelegram(n: Notification): string {
  const lines = [`<b>${escapeTelegramHtml(n.title)}</b>`];
  if (n.quote) lines.push(`<i>„${escapeTelegramHtml(n.quote)}”</i>`);
  if (n.excerpt) lines.push(escapeTelegramHtml(n.excerpt));
  lines.push(
    `<a href="${escapeTelegramHtml(n.link).replace(/"/g, '&quot;')}">${n.pageUrl ? 'page' : 'issue'}</a>`,
  );
  if (n.pageUrl) lines.push(`<a href="${escapeTelegramHtml(n.issueUrl).replace(/"/g, '&quot;')}">issue</a>`);
  return lines.join('\n');
}

export function telegramFromEnv(env: Env): NotifierAdapter | null {
  const token = readVar(env, 'JAMNOTATE_TELEGRAM_BOT_TOKEN') as string | undefined;
  const chatId = readVar(env, 'JAMNOTATE_TELEGRAM_CHAT_ID') as string | undefined;
  if (!token && !chatId) return null;
  if (!token || !chatId)
    throw new ConfigError('JAMNOTATE_TELEGRAM_*', 'both bot token and chat id are required');
  // Validated so the token cannot alter the request path; never logged.
  if (!TOKEN_RE.test(token)) throw new ConfigError('JAMNOTATE_TELEGRAM_BOT_TOKEN', 'invalid format');
  if (!CHAT_RE.test(chatId)) throw new ConfigError('JAMNOTATE_TELEGRAM_CHAT_ID', 'invalid format');
  return {
    name: 'telegram',
    send: (n, fetchFn) =>
      post('telegram', fetchFn, `https://api.telegram.org/bot${token}/sendMessage`, {
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          // Title, excerpt and quote are already shortened, so the escaped text stays far below 4096.
          text: formatTelegram(n),
          parse_mode: 'HTML',
          link_preview_options: { is_disabled: true },
        }),
      }),
  };
}
