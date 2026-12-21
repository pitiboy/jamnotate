/**
 * The complete jamnotate configuration schema: public variables (from `config-core.ts`) plus the server
 * and secret variables that only the gateway and CI read. Never import this file from `src/`.
 */
import {
  ConfigError,
  EMAIL_PROVIDERS,
  PUBLIC_VARS,
  parseValue,
  rawValue,
  type Env,
  type ParsedValue,
  type VarDef,
} from './config-core';

export * from './config-core';

export const CONFIG_VARS: readonly VarDef[] = [
  ...PUBLIC_VARS,
  // ---- server: gateway only ----
  {
    name: 'JAMNOTATE_REPO',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'repo',
    required: true,
    example: 'acme/site-comments',
    description: 'Private repository (`owner/name`) that stores the comment issues.',
  },
  {
    name: 'JAMNOTATE_LABEL',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'label',
    default: 'jamnotate',
    example: 'jamnotate',
    description: 'Label on every thread issue; page labels are `<label>:page:<slug>`.',
  },
  {
    name: 'JAMNOTATE_ACCESS_TEAM_DOMAIN',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'url',
    required: true,
    example: 'https://acme.cloudflareaccess.com',
    description: 'Cloudflare Access team domain (JWT issuer and JWKS host). Cloudflare adapter only.',
  },
  {
    name: 'JAMNOTATE_ACCESS_AUD',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'string',
    required: true,
    example: '4f6c...e21a',
    description: 'Application Audience (AUD) tag of the Access application. Cloudflare adapter only.',
  },
  {
    name: 'JAMNOTATE_ALLOWED_ORIGINS',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'list',
    default: '',
    example: 'https://preview.example.org',
    description:
      'Extra allowed `Origin`s (comma-separated). Empty = same origin only. No CORS headers are sent.',
  },
  {
    name: 'JAMNOTATE_RATE_LIMIT_PER_MINUTE',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'integer',
    default: '10',
    example: '20',
    description: 'Writes per user per minute (per gateway instance).',
  },
  {
    name: 'JAMNOTATE_SITE_URL',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'url',
    example: 'https://docs.example.org',
    description: 'Public site URL, used to build page links in notifications.',
  },
  {
    name: 'JAMNOTATE_NOTIFY_EXCERPT',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'boolean',
    default: 'false',
    example: 'true',
    description: 'Include a short excerpt of the commented page text in notifications.',
  },
  {
    name: 'JAMNOTATE_TELEGRAM_CHAT_ID',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'string',
    example: '-1001234567890',
    description: 'Telegram chat id. Telegram is enabled when this and the bot token are set.',
  },
  {
    name: 'JAMNOTATE_NTFY_URL',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'url',
    default: 'https://ntfy.sh',
    example: 'https://ntfy.example.org',
    description: 'ntfy server URL.',
  },
  {
    name: 'JAMNOTATE_NTFY_TOPIC',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'string',
    example: 'site-comments-7f3a9c',
    description: 'ntfy topic. ntfy is enabled when this is set. Use a hard-to-guess name on ntfy.sh.',
  },
  {
    name: 'JAMNOTATE_EMAIL_PROVIDER',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'enum',
    values: EMAIL_PROVIDERS,
    default: 'resend',
    example: 'mailgun',
    description: 'E-mail HTTP API flavour.',
  },
  {
    name: 'JAMNOTATE_EMAIL_API_URL',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'url',
    example: 'https://api.eu.mailgun.net/v3/mg.example.org/messages',
    description: 'Override of the provider endpoint (e.g. Mailgun EU region).',
  },
  {
    name: 'JAMNOTATE_EMAIL_FROM',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'string',
    example: 'jamnotate <notify@example.org>',
    description: 'Sender address. E-mail is enabled when this, the recipients and the API key are set.',
  },
  {
    name: 'JAMNOTATE_EMAIL_TO',
    kind: 'server',
    usedIn: ['gateway'],
    type: 'list',
    example: 'editor@example.org,author@example.org',
    description: 'Comma-separated recipients.',
  },
  // ---- secrets ----
  {
    name: 'JAMNOTATE_GITHUB_TOKEN',
    kind: 'secret',
    usedIn: ['gateway'],
    type: 'string',
    required: true,
    example: 'github_pat_…',
    description: 'Fine-grained PAT: Issues read/write on `JAMNOTATE_REPO` only.',
  },
  {
    name: 'JAMNOTATE_TELEGRAM_BOT_TOKEN',
    kind: 'secret',
    usedIn: ['gateway'],
    type: 'string',
    example: '123456:ABC…',
    description: 'Telegram bot token from @BotFather.',
  },
  {
    name: 'JAMNOTATE_NTFY_TOKEN',
    kind: 'secret',
    usedIn: ['gateway'],
    type: 'string',
    example: 'tk_…',
    description: 'Optional ntfy access token for protected topics.',
  },
  {
    name: 'JAMNOTATE_EMAIL_API_KEY',
    kind: 'secret',
    usedIn: ['gateway'],
    type: 'string',
    example: 're_…',
    description: 'API key of the e-mail provider.',
  },
  {
    name: 'JAMNOTATE_E2E_REPO',
    kind: 'server',
    usedIn: ['ci'],
    type: 'repo',
    example: 'acme/jamnotate-e2e',
    description: 'Throwaway private repo for the optional live e2e job (Actions variable).',
  },
  {
    name: 'JAMNOTATE_E2E_GITHUB_TOKEN',
    kind: 'secret',
    usedIn: ['ci'],
    type: 'string',
    example: 'github_pat_…',
    description: 'Token for the live e2e job (Actions secret, Issues read/write on the e2e repo only).',
  },
];

export function getVar(name: string): VarDef {
  const def = CONFIG_VARS.find((d) => d.name === name);
  if (!def) throw new Error(`unknown config variable ${name}`);
  return def;
}

export interface GatewayConfig {
  repo: { owner: string; name: string };
  label: string;
  githubToken: string;
  autocloseOrphaned: boolean;
  allowedOrigins: readonly string[];
  rateLimitPerMinute: number;
  siteUrl?: string;
  notifyExcerpt: boolean;
}

/** Read one variable for the gateway (any kind). Returns undefined when unset and without default. */
export function readVar(env: Env, name: string): ParsedValue | undefined {
  const def = getVar(name);
  const raw = rawValue(def, env);
  return raw === undefined ? undefined : parseValue(def, raw);
}

/** Read the gateway core configuration. Throws `ConfigError` on the first missing or invalid variable. */
export function readGatewayConfig(env: Env): GatewayConfig {
  const req = (name: string): ParsedValue => {
    const v = readVar(env, name);
    if (v === undefined) throw new ConfigError(name, 'missing');
    return v;
  };
  const [owner, name] = (req('JAMNOTATE_REPO') as string).split('/') as [string, string];
  const siteUrl = readVar(env, 'JAMNOTATE_SITE_URL') as string | undefined;
  const rateLimitPerMinute = req('JAMNOTATE_RATE_LIMIT_PER_MINUTE') as number;
  if (rateLimitPerMinute < 1) throw new ConfigError('JAMNOTATE_RATE_LIMIT_PER_MINUTE', 'must be at least 1');
  return {
    repo: { owner, name },
    label: req('JAMNOTATE_LABEL') as string,
    githubToken: req('JAMNOTATE_GITHUB_TOKEN') as string,
    autocloseOrphaned: req('JAMNOTATE_AUTOCLOSE_ORPHANED') as boolean,
    allowedOrigins: req('JAMNOTATE_ALLOWED_ORIGINS') as readonly string[],
    rateLimitPerMinute,
    ...(siteUrl ? { siteUrl } : {}),
    notifyExcerpt: req('JAMNOTATE_NOTIFY_EXCERPT') as boolean,
  };
}
