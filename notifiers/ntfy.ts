/** ntfy adapter: one JSON publish to `JAMNOTATE_NTFY_URL` (ntfy.sh or self-hosted). */
import { ConfigError, readVar, type Env } from '../shared/config-schema';
import { post, type NotifierAdapter } from './types';

const TOPIC_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function ntfyFromEnv(env: Env): NotifierAdapter | null {
  const topic = readVar(env, 'JAMNOTATE_NTFY_TOPIC') as string | undefined;
  if (!topic) return null;
  if (!TOPIC_RE.test(topic))
    throw new ConfigError('JAMNOTATE_NTFY_TOPIC', 'use 1-64 chars of A-Z, a-z, 0-9, _ or -');
  const url = readVar(env, 'JAMNOTATE_NTFY_URL') as string;
  const token = readVar(env, 'JAMNOTATE_NTFY_TOKEN') as string | undefined;
  return {
    name: 'ntfy',
    send: (n, fetchFn) =>
      // JSON publishing (POST to the server root) keeps non-ASCII titles out of HTTP headers.
      post('ntfy', fetchFn, `${url}/`, {
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          topic,
          title: n.title,
          message: [n.quote ? `„${n.quote}”` : '', n.excerpt].filter(Boolean).join('\n') || n.title,
          priority: n.type === 'thread.resolved' ? 2 : 3,
          tags: [n.type === 'thread.resolved' ? 'white_check_mark' : 'speech_balloon'],
          click: n.link,
        }),
      }),
  };
}
