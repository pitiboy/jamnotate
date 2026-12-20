/** Regenerates the variable table in docs/configuration.md from shared/config-schema.ts. */
import { readFileSync, writeFileSync } from 'node:fs';
import { format } from 'prettier';
import { CONFIG_VARS } from '../shared/config-schema';

export const START = '<!-- config-table:start -->';
export const END = '<!-- config-table:end -->';

const esc = (s: string): string => s.replace(/\|/g, '\\|');

export function renderTable(): string {
  const rows = CONFIG_VARS.map((d) => {
    const type = d.type === 'enum' ? (d.values ?? []).map((v) => `\`${v}\``).join(' / ') : d.type;
    const def =
      d.default === undefined ? (d.required ? '**required**' : '–') : `\`${d.default || '(empty)'}\``;
    const key = d.key ? `\`${d.key}\`` : '–';
    return `| \`${d.name}\` | ${d.kind} | ${d.usedIn.join(', ')} | ${key} | ${esc(type)} | ${def} | \`${esc(d.example)}\` | ${esc(d.description)} |`;
  });
  return [
    START,
    '',
    '| Variable | Kind | Used in | Runtime key | Type | Default | Example | Description |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...rows,
    '',
    END,
  ].join('\n');
}

/** Replace the table between the markers and format the result like the rest of the repo. */
export async function updateDoc(doc: string): Promise<string> {
  const s = doc.indexOf(START);
  const e = doc.indexOf(END);
  if (s < 0 || e < 0) throw new Error('config table markers not found');
  const raw = doc.slice(0, s) + renderTable() + doc.slice(e + END.length);
  return format(raw, { parser: 'markdown', singleQuote: true, printWidth: 110, trailingComma: 'all' });
}

if (process.argv[1]?.endsWith('gen-config-docs.ts')) {
  const path = 'docs/configuration.md';
  writeFileSync(path, await updateDoc(readFileSync(path, 'utf8')));
  console.log(`updated ${path}`);
}
