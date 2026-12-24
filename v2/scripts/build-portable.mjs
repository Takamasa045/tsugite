// Build just the two offline planning commands. No project loader, renderer,
// provider, credentials, remote lookups, approvals or write operations ship.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { units } from '../src/budget.mjs';
import { fail } from '../src/files.mjs';

const source = relative => readFile(new URL('../' + relative, import.meta.url), 'utf8');
const comment = text => text.split('\n').map(line => '// ' + line).join('\n') + '\n';

function section(source, from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start + from.length);
  if (start < 0 || end < 0) fail('Review the portable entry points before packaging: ' + from);
  return source.slice(start, end);
}

export async function portableScripts() {
  const header = comment('Tsugite v2 · offline proposals only\n' + await source('LICENSE'));
  const error = 'const fail = ' + fail.toString() + ';\n';
  const catalog = parse(await source('knowledge/story-frameworks/catalog.yaml'), { maxAliasCount: 0 });
  const story = await source('src/story.mjs');
  const consultation = [
    header, comment(await source('knowledge/story-frameworks/NOTICE.md')), error,
    await source('src/story-input.mjs'), await source('src/story-direction.mjs'),
    section(story, 'const DRAMA =', 'let catalogCache;'),
    'async function loadStoryCatalog() { const parsed = ' + JSON.stringify(catalog) + ';',
    section(story, '  if (!parsed ||', '  if (!process.env.TSUGITE_STORY_CATALOG) catalogCache'),
    '  return parsed; }',
    section(story, 'function exclusionTopics(', '  if (options.output) {'),
    section(story, '  return options.brief', 'export function reconfirmAgainst('),
    `const args = process.argv.slice(2);
const full = args.at(-1) === '--full' && args.length > 1;
if (full) args.pop();
if (!args.length || args.length > 2) fail('Expected one brief and optional duration in seconds');
console.log(JSON.stringify(await consult({request:args[0], seconds:args[1], brief:!full})));\n`
  ].join('\n');
  const report = (await source('src/revision-report.mjs'))
    .replace("import { units } from './budget.mjs';", units.toString())
    .replace("import { fail } from './files.mjs';", error);
  const revision = header + report + `
let content = '';
process.stdin.setEncoding('utf8');
for await (const piece of process.stdin) {
  content += piece;
  if (content.length > 4_000_000) fail('Proposal too large');
}
console.log(JSON.stringify(revisionReport(JSON.parse(content))));\n`;
  for (const body of [consultation, revision]) {
    if (/^\s*import\b|\b(?:fetch|import|eval|execFile|spawn|require|readFile|writeFile|WebSocket|Function)\s*\(|process\.env|\/Users\/|file:\/\//m.test(body)) {
      fail('Unexpected dependency in portable code');
    }
  }
  return { 'tsugite-story.mjs': consultation, 'tsugite-revise.mjs': revision };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 3) fail('Provide a new destination directory');
  const scripts = await portableScripts();
  const dir = process.argv[2];
  await mkdir(dir);
  for (const [name, code] of Object.entries(scripts)) await writeFile(path.join(dir, name), code, {flag:'wx'});
}
