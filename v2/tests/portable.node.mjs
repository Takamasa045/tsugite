import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, readdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { portableScripts } from '../scripts/build-portable.mjs';
import { consult } from '../src/story.mjs';
import { revisionReport } from '../src/revision-report.mjs';

test('offline clients use the same story, edit and credit logic without a project', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'tsugite-portable-'));
  t.after(() => rm(dir, { recursive:true, force:true }));
  const scripts = await portableScripts();
  for (const [name, code] of Object.entries(scripts)) await writeFile(path.join(dir, name), code);
  const run = (args, input) => spawnSync(process.execPath, args, { cwd:dir, encoding:'utf8', input });
  for (const request of ['同じ人物の衣装を維持して静かな18秒ループ。', '15秒の陶芸体験会の告知。CTA不要。', 'MV。赤い傘を残す。']) {
    const brief = JSON.parse(run(['tsugite-story.mjs', request]).stdout);
    assert.deepEqual(brief, await consult({ request, brief:true }));
    assert.ok(brief.staging.intent && brief.staging.stages.length);
    if (brief.seconds) assert.deepEqual(brief.staging.stages.map(s=>s.role), brief.timeline.map(s=>s.role));
    const full = JSON.parse(run(['tsugite-story.mjs', request, '--full']).stdout);
    assert.deepEqual(full, JSON.parse(JSON.stringify(await consult({ request }))));
    assert.equal(full.draft.staging, undefined);
  }
  const request = {
    cuts:[{id:'a',prompt:'first'},{id:'b',prompt:'second'}],
    changes:[{id:'b',prompt:'a different gesture'}],
    quotes:[{id:'b',service:'demo',credits:6}],
    accounts:{demo:{limit:20,spent:5,reserved:2}}
  };
  const expected = revisionReport(request);
  assert.deepEqual(JSON.parse(run(['tsugite-revise.mjs'],JSON.stringify(request)).stdout), expected);
  assert.deepEqual((await readdir(dir)).sort(), Object.keys(scripts).sort());
  await writeFile(path.join(dir,'proposal.json'),JSON.stringify(request));
  const cli = fileURLToPath(new URL('../bin/tsugite.mjs', import.meta.url));
  const args = [cli, 'revise','--proposal','proposal.json'];
  assert.deepEqual(JSON.parse(run(args).stdout).result, expected);
  assert.notEqual(run([...args,'--apply','no']).status, 0);
  delete request.quotes;
  const unknown = JSON.parse(run(['tsugite-revise.mjs'],JSON.stringify(request)).stdout);
  assert.deepEqual(unknown.unknown, ['b']);
  assert.ok(unknown.blocked.length);
});
