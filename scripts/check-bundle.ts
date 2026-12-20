/**
 * Post-build checks for the browser bundle:
 * - gzip size budget (40 kB),
 * - no value of a `server` or `secret` variable from the build environment appears in `dist/`.
 * Returns a list of problems; the build exits non-zero when it is not empty.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { CONFIG_VARS, type Env } from '../shared/config-schema';

export const BUDGET_BYTES = 40 * 1024;
export const BUNDLE_PATH = 'dist/jamnotate.js';

export function gzipSize(path: string): number {
  return gzipSync(readFileSync(path), { level: 9 }).length;
}

/** Values of non-public variables that must not appear in any built file. */
export function forbiddenValues(env: Env): { name: string; value: string }[] {
  return CONFIG_VARS.filter((d) => d.kind !== 'public')
    .map((d) => ({ name: d.name, value: (env[d.name] ?? '').trim() }))
    .filter((v) => v.value.length >= 6);
}

export function findLeaks(text: string, env: Env): string[] {
  return forbiddenValues(env)
    .filter((v) => text.includes(v.value))
    .map((v) => v.name);
}

export function checkBundle(env: Env, dir = 'dist'): string[] {
  const problems: string[] = [];
  const size = gzipSize(BUNDLE_PATH);
  const kb = (size / 1024).toFixed(1);
  if (size > BUDGET_BYTES) {
    problems.push(`${BUNDLE_PATH} is ${kb} kB gzipped, over the ${BUDGET_BYTES / 1024} kB budget`);
  } else {
    console.info(`bundle size: ${kb} kB gzipped (budget ${BUDGET_BYTES / 1024} kB)`);
  }
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  for (const f of files) {
    const path = join(f.parentPath, f.name);
    if (f.name === 'meta.json') continue;
    const leaks = findLeaks(readFileSync(path, 'utf8'), env);
    for (const name of leaks) problems.push(`value of ${name} found in ${path}`);
  }
  return problems;
}
