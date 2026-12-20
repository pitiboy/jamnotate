import { build } from 'esbuild';

/** Bundle a test-only entry point to a script string for `page.addScriptTag`. */
export async function bundleForTest(entry: string): Promise<string> {
  const out = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    write: false,
    target: 'es2020',
  });
  return out.outputFiles[0]!.text;
}
