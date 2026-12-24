import { isScalar, parse, parseDocument } from 'yaml';
import { buildPlan, currentPlan, planLocked, state } from './core.mjs';
import { fail, fileHash, hash, json, locked, read, readJSON, write } from './files.mjs';
import { reserve } from './budget.mjs';
import { creditAccounts, taskQuote } from './estimate.mjs';
import { patchCuts, revisionReport } from './revision-report.mjs';

// Edit scalar ranges only. Re-serializing the whole file would lose comments,
// authored formatting and the original spelling of unrelated settings.
function candidate(source, changes) {
  const doc = parseDocument(source);
  if (doc.errors.length) fail('Cannot edit invalid YAML');
  const config = doc.toJS({ maxAliasCount: 0 });
  const slots = [];
  for (const [i, item] of (config.use ?? []).entries()) {
    const field = typeof item === 'string' ? ['use', i] : ['use', i, 'path'];
    slots.push({ field, cut: { id: 'input-' + i, path: item.path ?? item } });
  }
  for (const [i, item] of (config.make ?? []).entries()) {
    if (item.kind !== 'audio') slots.push({ field: ['make', i, 'prompt'], cut: { id: item.id, prompt: item.prompt } });
  }
  const cuts = slots.map(slot => slot.cut);
  const patched = patchCuts(cuts, changes);
  const edits = [];
  for (const [index, { field, cut }] of slots.entries()) {
    if (!patched.changed.includes(cut.id)) continue;
    const node = doc.getIn(field, true);
    if (!isScalar(node) || !node.range || node.anchor || node.tag) fail('Expected a plain editable YAML value');
    const replacement = patched.cuts[index].path ?? patched.cuts[index].prompt;
    const [start, end] = node.range;
    const newline = source.slice(start, end).match(/\r?\n$/)?.[0] ?? '';
    edits.push({ start, end, text: JSON.stringify(replacement) + newline });
    const parent = field.slice(0, -1).reduce((obj, key) => obj[key], config);
    parent[field.at(-1)] = replacement;
  }
  let proposed = source;
  for (const { start, end, text } of edits.sort((a, b) => b.start - a.start)) {
    proposed = proposed.slice(0, start) + text + proposed.slice(end);
  }
  if (json(parse(proposed, { maxAliasCount: 0 })) !== json(config)) fail('Unexpected YAML changes');
  return { proposed, cuts, changed: patched.changed };
}

// A change must not shift other cuts, alter the soundtrack, swap plugins,
// or silently widen its scope when project files change under the preview.
function surroundings(plan, changed) {
  const keep = item => !changed.includes(item.id);
  return {
    ...plan, configHash: undefined,
    tasks: plan.tasks.filter(keep), inputs: plan.inputs.filter(keep),
    timeline: { ...plan.timeline, clips: plan.timeline.clips.map(c =>
      keep(c) ? c : { id: c.id, seconds: c.seconds, start: c.start }) }
  };
}

async function checkMedia(root, before, after, state, changed) {
  const problems = [];
  for (const task of before.tasks.filter(t => changed.includes(t.id))) {
    if (['uncertain', 'reserved'].includes(taskQuote(task, state).state)) {
      problems.push('Resolve the previous reservation first: ' + task.id);
    }
  }
  for (const task of after.tasks) {
    const { id, state: kind } = taskQuote(task, state);
    if (kind !== 'reuse') {
      if (!changed.includes(id)) problems.push('Untouched media is not ready: ' + id);
      continue;
    }
    const job = state.jobs[task.key];
    const clip = [...after.timeline.clips, ...after.timeline.audio].find(c => c.taskKey === task.key);
    if (!clip || clip.path !== job.path || await fileHash(root, clip.path) !== job.hash) {
      fail('Completed media changed: ' + id);
    }
  }
  return problems;
}

export async function revise(root, changeFile, apply) {
  if (typeof changeFile !== 'string' || !changeFile.endsWith('.json') || changeFile.startsWith('.tsugite/')) {
    fail('Use a project JSON file for cut changes');
  }
  return locked(root, async () => {
    const { plan: before, digest } = await currentPlan(root);
    const changes = await readJSON(root, changeFile);
    const source = await read(root, 'tsugite.yaml');
    if (hash(source) !== before.configHash) fail('Project changed during preview');
    const { proposed, cuts, changed } = candidate(source, changes);
    const after = await buildPlan(root, proposed);
    if (json(surroundings(before, changed)) !== json(surroundings(after, changed))) {
      fail('Revision changes other media or settings');
    }
    const s = await state(root);
    const quotes = after.tasks.filter(t => changed.includes(t.id)).map(t => taskQuote(t, s));
    const report = revisionReport({ cuts, changes, quotes, accounts: creditAccounts(after, s) });
    report.blocked.push(...await checkMedia(root, before, after, s, changed));
    // The preview contains no text from other shots or private provider settings.
    delete report.cuts;
    report.quotes = quotes;
    const previewId = hash(json({ digest, after, report, ledger: s.ledger, jobs: s.jobs }));
    const result = { ...report, digest, previewId, applied: false };
    if (apply === undefined) return result;
    if (apply !== previewId) fail('Stale revision preview; preview again');
    if (report.blocked.length) fail('Revision blocked: ' + report.blocked.join(', '));
    if (!changed.length) return result;
    reserve(s.ledger, after.tasks.map(t => ({ id: t.key, ...t.quote })), after.budget);
    if (await fileHash(root, 'tsugite.yaml') !== before.configHash) fail('Project changed during preview');
    const backup = '.tsugite/revisions/' + previewId + '.yaml';
    await write(root, backup, source);
    await write(root, 'tsugite.yaml', proposed);
    const next = await planLocked(root);
    if (next.digest !== hash(json(after))) fail('Project changed during replan; inspect the new plan and backup');
    return { ...result, applied: true, backup, nextDigest: next.digest, waitingFor: next.waitingFor };
  });
}
