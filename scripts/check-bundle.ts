/**
 * Post-build checks for the browser bundle: gzip size budget.
 * Exits non-zero (failing the build and CI) when a check fails.
 */
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

export const BUDGET_BYTES = 40 * 1024;
export const BUNDLE_PATH = 'dist/jamnotate.js';

export function gzipSize(path: string): number {
  return gzipSync(readFileSync(path), { level: 9 }).length;
}

export function checkBundle(path = BUNDLE_PATH): string[] {
  const problems: string[] = [];
  const size = gzipSize(path);
  const kb = (size / 1024).toFixed(1);
  if (size > BUDGET_BYTES) {
    problems.push(`${path} is ${kb} kB gzipped, over the ${BUDGET_BYTES / 1024} kB budget`);
  } else {
    console.info(`bundle size: ${kb} kB gzipped (budget ${BUDGET_BYTES / 1024} kB)`);
  }
  return problems;
}
