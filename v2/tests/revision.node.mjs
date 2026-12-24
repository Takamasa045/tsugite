import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyFile, appendFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture, settings, page } from './helpers.mjs';
import { plan, make, state, status, exportVideo } from '../src/core.mjs';
import { newPlugin, addPlugin } from '../src/plugins.mjs';
import { fileHash, read, readJSON, write } from '../src/files.mjs';
import { revise } from '../src/revision.mjs';

const cli = fileURLToPath(new URL('../bin/tsugite.mjs', import.meta.url));
const exec = promisify(execFile);
async function run(root, ...args) {
  const { stdout } = await exec(process.execPath, [cli, 'revise', '--project', root, '--changes', 'edits.json', ...args]);
  return JSON.parse(stdout).result;
}

// This test-only local plugin copies the synthetic fixture. Prices change with
// the replacement prompt, so quoting the old task would produce a wrong result.
async function sample(t, limit = 10) {
  const { root, home } = await fixture(t);
  const plug = path.join(home, 'test-price');
  await newPlugin(plug, 'test-price');
  await write(plug, 'index.mjs', `import {copyFile} from 'node:fs/promises';
    export default {
      quote: task => ({service:'demo', credits:task.prompt.startsWith('new') ? 3.25 : 1.5}),
      make: async ({sample,output}) => {await copyFile(sample,output);return {credits:1.25};}
    };`);
  await addPlugin(root, plug);
  await settings(root, { length: 8, budget: { demo: limit },
    make: ['one', 'two', 'three'].map(id => ({ id, with: 'test-price', prompt: id, seconds: 2 })) });
  const source = (await read(root, 'tsugite.yaml')).replace('prompt: one', 'prompt: one # preserve this comment');
  await write(root, 'tsugite.yaml', source);
  await write(root, 'edits.json', [{ id: 'two', prompt: 'new: keep #2\nsecond line' }]);
  const first = await plan(root);
  const ui = await page(t, root);
  assert.equal((await ui.submit('approve', {stage:'plan'})).status, 303);
  assert.equal((await make(root)).made, 3);
  return { root, source, ui, first };
}

test('CLI preview, scoped edit, fresh human checks, generated reuse and export', async t => {
  const { root, source, ui, first } = await sample(t);
  const old = await state(root);
  const preview = await run(root);
  assert.deepEqual(preview.changed, ['two']);
  assert.deepEqual(preview.kept, ['input-0', 'one', 'three']);
  assert.deepEqual(preview.regenerate, ['two']);
  assert.deepEqual(preview.costs.demo, { additional:3.25, spent:3.75, reserved:0, limit:10, remaining:3 });
  assert.equal(preview.applied, false);
  assert.equal(preview.cuts, undefined);
  assert.equal(await read(root, 'tsugite.yaml'), source);
  assert.deepEqual(await state(root), old);
  await assert.rejects(run(root, '--apply', 'old-preview'), /Stale revision/);
  const result = await run(root, '--apply', preview.previewId);
  assert.equal(result.applied, true);
  assert.equal(await read(root, result.backup), source);
  assert.equal(await read(root, 'tsugite.yaml'), source.replace('prompt: two', 'prompt: ' + JSON.stringify('new: keep #2\nsecond line')));
  assert.deepEqual(await state(root), old);
  await assert.rejects(make(root), /Waiting for plan/);
  const after = await status(root);
  assert.deepEqual(after.estimate.regenerate, ['two']);
  assert.deepEqual(after.estimate.reused, ['one','three']);
  assert.equal(after.estimate.costs.demo.additional, 3.25);
  assert.deepEqual(after.checks, {plan:'waiting',clips:'waiting',final:'waiting'});
  await ui.refresh();
  assert.match(ui.html, /To generate · two/);
  assert.match(ui.html, /Reusing 2 completed items/);
  assert.match(ui.html, /Remaining after this plan 3/);
  assert.equal((await ui.submit('approve', {stage:'plan'})).status, 303);
  const made = await make(root);
  assert.equal(made.made, 1);
  assert.equal(made.reused, 2);
  const now = await state(root);
  assert.equal(now.ledger.entries.length, 4);
  for (const n of [0,2]) {
    const key = first.plan.tasks[n].key;
    assert.equal(after.plan.tasks[n].key, key);
    assert.deepEqual(now.jobs[key], old.jobs[key]);
    assert.equal(await fileHash(root, old.jobs[key].path), old.jobs[key].hash);
  }
  assert.notEqual(after.plan.tasks[1].key, first.plan.tasks[1].key);
  assert.equal((await status(root)).estimate.costs.demo.additional, 0);
  await ui.refresh();
  assert.equal((await ui.submit('approve', {stage:'clips'})).status, 303);
  assert.ok(Math.abs((await exportVideo(root)).seconds - 8) < 0.05);
  await write(root, 'edits.json', [{id:'two',prompt:'two'}]);
  const revert = await run(root);
  assert.deepEqual(revert.reused, ['two']);
  assert.deepEqual(revert.regenerate, []);
  assert.equal(revert.costs.demo.additional, 0);
});

test('over-limit changes are priced but cannot mutate the project', async t => {
  const { root, source, ui } = await sample(t, 5);
  await ui.refresh();
  assert.equal((await ui.submit('retry', { id:'two' })).status, 409);
  assert.equal(await readJSON(root, '.tsugite/retries.json', null), null);
  const preview = await revise(root, 'edits.json');
  assert.equal(preview.costs.demo.remaining, -2);
  assert.match(preview.blocked.join(), /Budget exceeded/);
  await assert.rejects(revise(root, 'edits.json', preview.previewId), /Revision blocked/);
  assert.equal(await read(root, 'tsugite.yaml'), source);
  assert.equal((await status(root)).checks.plan, 'approved');
});

test('blocked on tampering, an unresolved task, or a change to the quote input', async t => {
  const { root, source, first } = await sample(t);
  const preview = await revise(root, 'edits.json');
  await write(root, 'edits.json', [{id:'two', prompt:'new description'}]);
  await assert.rejects(revise(root, 'edits.json', preview.previewId), /Stale revision/);
  const s = await state(root);
  s.ledger.entries[1].status = 'uncertain';
  s.jobs[first.plan.tasks[1].key].status = 'uncertain';
  await write(root, '.tsugite/state.json', s);
  const unresolved = await revise(root, 'edits.json');
  assert.match(unresolved.blocked.join(), /previous reservation/);
  await assert.rejects(revise(root, 'edits.json', unresolved.previewId), /Revision blocked/);
  await appendFile(path.join(root, s.jobs[first.plan.tasks[0].key].path), 'changed');
  await assert.rejects(revise(root, 'edits.json'), /Completed media changed/);
  assert.equal(await read(root, 'tsugite.yaml'), source);
});

test('replace one local input, preserve its timing and settings, no generation', async t => {
  const { root } = await fixture(t);
  await copyFile(path.join(root,'assets/intro.mp4'),path.join(root,'assets/other.mp4'));
  await settings(root, {use:['assets/intro.mp4', {path:'assets/intro.mp4', start:1, seconds:2, volume:0.5}]});
  const original = await plan(root);
  await write(root, 'edits.json', [{id:'input-1',path:'assets/other.mp4'}]);
  const preview = await revise(root, 'edits.json');
  assert.deepEqual(preview.replace, ['input-1']);
  assert.deepEqual(preview.costs, {});
  await revise(root, 'edits.json', preview.previewId);
  const expected = structuredClone(original.plan.timeline);
  expected.clips[1].path = 'assets/other.mp4';
  assert.deepEqual((await readJSON(root, '.tsugite/plan.json')).timeline, expected);
  const noop = await revise(root, 'edits.json');
  assert.deepEqual(noop.changed, []);
  assert.equal((await revise(root, 'edits.json', noop.previewId)).applied, false);
  await write(root, 'edits.json', [{id:'input-1', path:'assets/../secret'}]);
  await assert.rejects(revise(root, 'edits.json'), /Unsafe/);
});

test('pending unchanged media prevents silently widening a one-cut request', async t => {
  const { root } = await fixture(t);
  await settings(root, {make:['one','two'].map(id=>({id,with:'local',seconds:1,prompt:id}))});
  await plan(root);
  await write(root, 'edits.json', [{id:'two',prompt:'new'}]);
  const preview = await revise(root, 'edits.json');
  assert.match(preview.blocked.join(), /Untouched media is not ready: one/);
  await assert.rejects(revise(root, 'edits.json', preview.previewId), /Revision blocked/);
  assert.deepEqual((await state(root)).jobs, {});
});
