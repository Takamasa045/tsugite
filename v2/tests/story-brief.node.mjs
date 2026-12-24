import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { consult, checkStoryFile, loadStoryCatalog } from '../src/story.mjs';

const run = promisify(execFile);
const cli = fileURLToPath(new URL('../bin/tsugite.mjs', import.meta.url));

test('a clear brief needs no repeat questions and an explicit duration takes priority', async () => {
  const request = '1分30秒の短編。残したいのは主人公の赤い傘。';
  const result = await consult({ request });
  assert.equal(result.draft.allocation.seconds, 90);
  assert.deepEqual(result.questions, []);
  assert.deepEqual(result.draft.open_questions, []);
  assert.deepEqual(result.draft.protected_elements, ['残したいのは主人公の赤い傘']);
  const brief = await consult({ request, seconds: 20, brief: true });
  assert.equal(brief.seconds, 20);
  assert.equal(brief.duration_source, 'argument');
  assert.equal(brief.timeline.at(-1).end, 20);
});

test('a cut length does not answer the total duration question', async () => {
  const request = '冒頭3秒は湖。ラスト5秒は遠景。尺は未定。';
  const brief = await consult({ request, brief: true });
  assert.equal(brief.duration_source, 'undecided');
  assert.equal(brief.seconds, null);
  assert.deepEqual(brief.timeline, []);
  assert.ok(brief.questions.some(q => q.includes('完成尺')));
  const none = await consult({ request: '30秒の短編。固定条件は特になし。', brief: true });
  assert.deepEqual(none.questions, []);
  assert.deepEqual(none.protected_elements, []);
});

test('a loop returns to its opening, an ad keeps its call to action, a refusal excludes it', async () => {
  const request = '冬の夜道の静かな18秒ループ。最初と最後のフレームを一致させる。';
  const loop = await consult({ request, brief: true });
  assert.equal(loop.primary.id, 'looped-short');
  assert.match(loop.timeline.at(-1).role, /開始像へ復帰/);
  assert.ok(!JSON.stringify(loop.timeline).match(/CTA|Hook|証拠/));
  const ad = await consult({ request: '縦型広告。申し込みを促す。', seconds: 15, brief: true });
  assert.match(ad.timeline.at(-1).role, /CTA|Action/);
  const noAd = await consult({ request: '20秒の観光地紹介。申し込みへの誘導は入れない。', brief: true });
  assert.ok(noAd.timeline.every(phase => !/CTA|Action|申込/.test(phase.role)));
});

test('an approved story structure wins over unrelated script and music keywords', async () => {
  const request = '起承転結を採用済み。台本は確定。90秒のMV。歌詞とサビは変更しない。';
  const result = await consult({ request, brief: true });
  assert.equal(result.entry, 'decided');
  assert.equal(result.primary.id, 'kishotenketsu');
  assert.deepEqual(result.timeline.map(p => p.role), ['起', '承', '転', '結']);
  assert.equal(result.music, 'unknown');
  const music = await consult({ request: '90秒のMV。サビはまだ聴いていない。', brief: true });
  assert.ok(music.timeline.every(p => !/サビ|メロ|歌詞|拍/.test(p.role)));
});

test('available structures receive a continuous, exact millisecond timeline', async () => {
  const catalog = await loadStoryCatalog();
  for (const f of catalog.frameworks) {
    const result = await consult({ request: f.id, entry: 'decided', seconds: 37.125 });
    assert.equal(result.draft.form.id, f.id);
    const { phases } = result.draft.allocation;
    assert.equal(phases.length, f.flow.length);
    let end = 0;
    for (const phase of phases) {
      assert.ok(phase.milliseconds > 0);
      assert.equal(phase.start_ms, end);
      end = phase.end_ms;
    }
    assert.equal(end, 37125);
  }
});

test('brief is read-only by default, --output writes a complete, valid draft', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'tsugite-brief-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const args = [cli, 'plugin', 'story', 'consult', '--request', '30秒の告知。衣装は固定。', '--brief'];
  const { stdout } = await run(process.execPath, args, { cwd: root });
  const { ok, result } = JSON.parse(stdout);
  assert.equal(ok, true);
  assert.equal(result.generated, false);
  assert.equal(result.external_send, false);
  assert.equal(result.approval, 'not-requested');
  assert.equal(result.duration_source, 'request');
  assert.equal(result.wrote, null);
  assert.equal(result.draft, undefined);
  assert.deepEqual(await fs.readdir(root), []);
  const saved = await run(process.execPath, [...args, '--output', 'draft.json'], { cwd: root });
  assert.equal(JSON.parse(saved.stdout).result.wrote, 'draft.json');
  const plan = JSON.parse(await fs.readFile(path.join(root, 'draft.json'), 'utf8'));
  assert.equal(plan.form.id, result.primary.id);
  assert.deepEqual(plan.protected_elements, result.protected_elements);
  assert.deepEqual(plan.allocation.phases.map(({ start, end, role }) => ({ start, end, role })), result.timeline);
  assert.equal((await checkStoryFile(root, 'draft.json')).mechanical.ok, true);
  await assert.rejects(run(process.execPath, [cli, 'plugin', 'story', 'check', 'draft.json', '--brief'], { cwd: root }));
  await assert.rejects(run(process.execPath, [cli, 'plugin', 'list', '--brief'], { cwd: root }));
});

test('delivery format does not force an ad and an explicit loop survives scenery keywords', async () => {
  const quiet = await consult({ request: '15秒の縦型SNS。自然の静かな観察映像。', brief: true });
  assert.equal(quiet.seconds, 15);
  assert.notEqual(quiet.primary.id, 'looped-short');
  assert.ok(!/CTA|Action/.test(quiet.timeline.at(-1).role));
  const loop = await consult({ request: '静かな夜の風景。18秒のループ。', brief: true });
  assert.equal(loop.primary.id, 'looped-short');
  const sound = await consult({ request: '告知。BGMをループ再生。20秒で仕上げてください。', brief: true });
  assert.equal(sound.seconds, 20);
  assert.equal(sound.primary.id, 'aida');
});

test('preserving a call to action and excluding one are distinct requests', async () => {
  const kept = await consult({ request: 'AIDA型を採用した告知。CTAは変更しない。', brief: true });
  assert.equal(kept.primary.id, 'aida');
  assert.deepEqual(kept.protected_elements, ['CTAは変更しない']);
  const omitted = await consult({ request: 'CTA不要の18秒ループ。', brief: true });
  assert.equal(omitted.seconds, 18);
  assert.deepEqual(omitted.protected_elements, ['CTA不要']);
  assert.equal(omitted.timeline.at(-1).role, '開始像へ復帰');
});
