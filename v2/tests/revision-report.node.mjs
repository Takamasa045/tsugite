import { test } from 'node:test';
import assert from 'node:assert/strict';
import { patchCuts, quoteSummary, revisionReport } from '../src/revision-report.mjs';

const cuts = [
  { id: 'intro', prompt: 'Dawn', seconds: 2 },
  { id: 'input-0', path: 'assets/山.mp4', start: 1 },
  { id: 'outro', prompt: 'Evening', options: { audio: true } },
  { id: 'credits', path: 'assets/end.png' },
];
const changes = [
  { id: 'outro', prompt: 'Night' },
  { id: 'input-0', path: 'assets/雪/山 2.mp4' },
  { id: 'intro', prompt: 'Dawn' },
];
const account = { spent: 0.1, reserved: 0.2, limit: 0.6 };

test('a revision preserves cut order and settings, separates replacements and never approves or generates', () => {
  const before = structuredClone({ cuts, changes });
  const report = revisionReport({ cuts, changes, quotes: [{ id: 'outro', service: 'local', credits: 0 }] });
  assert.deepEqual(report, {
    cuts: [before.cuts[0], { ...changes[1], start: 1 }, { ...changes[0], options: { audio: true } }, before.cuts[3]],
    changed: ['input-0', 'outro'], kept: ['intro', 'credits'], replace: ['input-0'],
    regenerate: ['outro'], reused: [], unknown: [], blocked: [],
    costs: { local: { additional: 0, spent: null, reserved: null, limit: null, remaining: null } },
    generated: false, approval: 'not-requested',
  });
  assert.deepEqual({ cuts, changes }, before);
  const same = revisionReport({ cuts, changes: [changes[2]] });
  assert.deepEqual(same.kept, ['intro', 'input-0', 'outro', 'credits']);
  assert.deepEqual(same.changed, []);
  assert.deepEqual(same.costs, {});
  assert.deepEqual(same.blocked, []);
});

test('only one prompt or asset path of a known cut can be edited once', () => {
  const full = Array.from({ length: 100 }, (_, i) => ({ id: 'cut-' + i, prompt: 'a' }));
  assert.deepEqual(patchCuts(full, [{ id: 'cut-99', prompt: 'b' }]).changed, ['cut-99']);
  const edit = { id: 'intro', prompt: 'b' };
  for (const invalid of [[], null, [null], [cuts[0], cuts[0]], [...full, cuts[0]],
    [cuts[0], { id: 'A', prompt: 'a' }], [{ ...edit, path: 'assets/x' }], [{ id: 'intro' }]]) {
    assert.throws(() => patchCuts(invalid, [edit]));
  }
  for (const invalid of [[], null, [null], [changes[0], changes[0]], [{ id: 'missing', prompt: 'a' }],
    [{ id: 'intro', path: 'assets/x' }], [{ id: 'input-0', prompt: 'a' }], [{ ...changes[0], seconds: 3 }],
    [{ id: 'intro', prompt: 'x'.repeat(10001) }],
    [{ ...changes[0], path: 'assets/x' }], [{ id: 'intro', prompt: ' ' }], [{ id: 'intro', prompt: 42 }]]) {
    assert.throws(() => patchCuts(cuts, invalid));
  }
});

test('asset paths obey portable project restrictions on both sides of a patch', () => {
  for (const path of ['/assets/f', 'elsewhere/f', 'assets/', 'assets/../f', 'assets/./f', 'assets//f',
    'assets/a\\b', 'assets/f:stream', 'assets/f\0', 'assets/a. ', 'assets/con.mp4', 'assets/LPT1/f']) {
    const invalid = { id: 'input-0', path };
    assert.throws(() => patchCuts(cuts, [invalid]), /path/i);
    assert.throws(() => patchCuts([invalid], [changes[1]]), /path/i);
  }
});

test('new, reserved and reusable quotes are counted separately and never pooled across services', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];
  const quotes = [
    { id: 'b', service: 'film', credits: 0.2, state: 'new' },
    { id: 'a', service: 'film', credits: 0.1 },
    { id: 'c', service: 'film', credits: 0.2, state: 'reserved' },
    { id: 'd', service: 'film', credits: 9, state: 'reuse' },
    { id: 'e', service: 'sound', credits: 0.000001 },
  ];
  const accounts = { film: account, sound: { spent: 0, reserved: 0, limit: 1 } };
  const result = quoteSummary(ids, quotes, accounts);
  assert.deepEqual(result.regenerate, ['a', 'b', 'c', 'e']);
  assert.deepEqual(result.reused, ['d']);
  assert.deepEqual(result.blocked, []);
  assert.deepEqual(result.costs, {
    film: { ...account, additional: 0.3, remaining: 0 },
    sound: { ...accounts.sound, additional: 0.000001, remaining: 0.999999 },
  });
  const over = quoteSummary(ids, quotes, { ...accounts, film: { ...account, limit: 0.599999 } });
  assert.equal(over.costs.film.remaining, -0.000001);
  assert.match(over.blocked.join(' '), /film/);
});

test('missing estimates and uncertain outcomes do not become free or trigger an automatic retry', () => {
  const unquoted = revisionReport({ cuts, changes });
  assert.deepEqual(unquoted.unknown, ['outro']);
  assert.match(unquoted.blocked.join(' '), /outro/);
  const result = quoteSummary(['a', 'b', 'c', 'd'], [
    { id: 'a', service: 'film', credits: 0.1 },
    { id: 'b', service: 'film', credits: null },
    { id: 'c', service: 'sound', credits: 0.2, state: 'uncertain' },
    { id: 'd', service: 'film' },
  ], { film: account, sound: account });
  assert.deepEqual(result.unknown, ['b', 'c', 'd']);
  assert.deepEqual(result.regenerate, ['a', 'b', 'd']);
  assert.equal(result.costs.film.additional, null);
  assert.equal(result.costs.film.remaining, null);
  assert.equal(result.costs.sound.additional, null);
  assert.match(result.blocked.join(' '), /uncertain/i);
});

test('partial accounts keep known costs, and a reservation must be backed by the account', () => {
  const quote = { id: 'a', service: 'film', credits: 0.3 };
  const partial = quoteSummary(['a'], [quote], { film: { spent: 0, limit: null } });
  assert.deepEqual(partial.costs.film, { additional: 0.3, spent: 0, reserved: null, limit: null, remaining: null });
  assert.match(partial.blocked.join(' '), /film/);
  const reserved = { ...quote, state: 'reserved' };
  assert.ok(quoteSummary(['a'], [reserved]).blocked.length);
  assert.ok(quoteSummary(['a'], [reserved], { film: account }).blocked.length);
  assert.deepEqual(quoteSummary(['a'], [{ ...quote, state: 'reuse' }]).blocked, []);
});

test('quotes must match the changed generated cuts, and prices, accounts and sums must be safe', () => {
  assert.deepEqual(quoteSummary([]), { regenerate: [], reused: [], unknown: [], blocked: [], costs: {} });
  const quote = { id: 'outro', service: 'film', credits: 1 };
  for (const quotes of [null, [null], [quote, quote], [quote, { ...quote, id: 'input-0' }],
    [{ ...quote, id: 'intro' }], [{ ...quote, id: 'unknown' }], [{ ...quote, state: 'paid' }],
    [{ ...quote, service: '../bad' }], [{ ...quote, price: 0 }]]) {
    assert.throws(() => revisionReport({ cuts, changes, quotes }));
  }
  for (const credits of [-1, 0.0000001, '0', NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => quoteSummary(['outro'], [{ ...quote, credits }]));
    assert.throws(() => quoteSummary([], [], { film: { spent: credits } }));
  }
  for (const accounts of [null, [], { film: null }, { film: { total: 1 } }, { 'not safe': account }]) {
    assert.throws(() => quoteSummary([], [], accounts));
  }
  assert.throws(() => quoteSummary(['a', 'a']));
  assert.throws(() => quoteSummary(['a', 'b'], ['a', 'b'].map(id => ({ id, service: 'film', credits: 5e9 }))));
  assert.throws(() => quoteSummary(['outro'], [quote], { film: { spent: 5e9, reserved: 5e9 } }));
});
