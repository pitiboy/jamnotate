import { build } from 'esbuild';
import { readFileSync } from 'node:fs';
import { checkBundle } from './check-bundle';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  version: string;
};

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'dist/jamnotate.js',
  bundle: true,
  format: 'iife',
  target: ['es2020', 'chrome90', 'firefox90', 'safari15'],
  minify: true,
  sourcemap: true,
  legalComments: 'none',
  define: { __JAMNOTATE_VERSION__: JSON.stringify(pkg.version) },
  logLevel: 'info',
});

const problems = checkBundle();
if (problems.length > 0) {
  for (const p of problems) console.error(`error: ${p}`);
  process.exit(1);
}
