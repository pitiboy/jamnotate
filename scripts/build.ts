import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { ConfigError } from '../shared/config-schema';
import { browserBuildOptions, gatewayBuildOptions } from './bundle';
import { checkBundle } from './check-bundle';

try {
  const options = browserBuildOptions(process.env);
  const result = await build({ ...options, logLevel: 'info' });
  await build({ ...gatewayBuildOptions(), logLevel: 'info' });
  mkdirSync('dist', { recursive: true });
  writeFileSync('dist/meta.json', JSON.stringify(result.metafile));
} catch (e) {
  if (e instanceof ConfigError) {
    console.error(`config error: ${e.message}`);
    process.exit(1);
  }
  throw e;
}

const problems = checkBundle(process.env);
if (problems.length > 0) {
  for (const p of problems) console.error(`error: ${p}`);
  process.exit(1);
}
