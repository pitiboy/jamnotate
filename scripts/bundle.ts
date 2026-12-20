import { build, type BuildOptions } from 'esbuild';
import { readFileSync } from 'node:fs';
import { readPublicConfig, type Env } from '../shared/config-schema';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
  version: string;
};

/**
 * esbuild options for the browser bundle. Only the validated public config is injected (`define`), so no
 * other environment variable can reach the bundle. Throws `ConfigError` on invalid public variables.
 */
export function browserBuildOptions(env: Env): BuildOptions {
  const publicConfig = readPublicConfig(env);
  return {
    entryPoints: ['src/index.ts'],
    outfile: 'dist/jamnotate.js',
    bundle: true,
    format: 'iife',
    target: ['es2020', 'chrome90', 'firefox90', 'safari15'],
    minify: true,
    sourcemap: true,
    legalComments: 'none',
    metafile: true,
    define: {
      __JAMNOTATE_VERSION__: JSON.stringify(pkg.version),
      __JAMNOTATE_BUILD_CONFIG__: JSON.stringify(publicConfig),
    },
  };
}

/** Build the browser bundle in memory and return its code (used by the secret-leak test). */
export async function bundleToString(env: Env): Promise<string> {
  const result = await build({ ...browserBuildOptions(env), write: false, sourcemap: false });
  const js = result.outputFiles.find((f) => f.path.endsWith('.js'));
  if (!js) throw new Error('no output');
  return js.text;
}

/** esbuild options for the Cloudflare gateway adapter (server-side, no env values inlined). */
export function gatewayBuildOptions(): BuildOptions {
  return {
    entryPoints: ['gateway/cloudflare/index.ts'],
    outfile: 'dist/gateway/cloudflare.mjs',
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    minify: false,
    sourcemap: false,
    legalComments: 'inline',
    banner: { js: `// jamnotate gateway (Cloudflare Pages adapter) ${pkg.version} - MIT licence` },
  };
}
