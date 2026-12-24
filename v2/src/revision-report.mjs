import { units } from './budget.mjs';
import { fail } from './files.mjs';

// The portable report has no filesystem or plugin runtime. Match pluginID and
// the lexical checks in inside(); the local caller still checks actual files.
const validID = id => typeof id === 'string' && /^[a-z][a-z0-9-]{0,63}$/.test(id);
const device = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)(?:\.|$)/i;

function checkRecord(value, label, fields) {
  if (!value || typeof value !== 'object' || ![Object.prototype, null].includes(Object.getPrototypeOf(value))
    || (fields && Object.keys(value).some(key => !fields.includes(key)))) fail('Invalid ' + label);
}

function cutField(cut) {
  checkRecord(cut, 'cut');
  if (!validID(cut.id)) fail('Invalid cut id');
  if (Object.hasOwn(cut, 'prompt') === Object.hasOwn(cut, 'path')) fail('Cut needs exactly one prompt or path');
  if (Object.hasOwn(cut, 'prompt')) {
    if (typeof cut.prompt !== 'string' || !cut.prompt.trim() || cut.prompt.length > 10000) fail('Invalid cut prompt');
    return 'prompt';
  }
  if (typeof cut.path !== 'string' || !cut.path.startsWith('assets/')
    || cut.path.split('/').some(p => !p || /[\\:<>"|?*\x00-\x1f]/.test(p) || /[. ]$/.test(p) || device.test(p))) {
    fail('Unsafe cut path, expected a file inside assets/');
  }
  return 'path';
}

export function patchCuts(cuts, changes) {
  if (!Array.isArray(cuts) || !cuts.length || cuts.length > 100) fail('Expected 1–100 cuts');
  if (!Array.isArray(changes) || !changes.length || changes.length > 100) fail('Expected 1–100 changes');
  const fields = new Map(), edits = new Map();
  for (const cut of cuts) {
    const field = cutField(cut);
    if (fields.has(cut.id)) fail('Duplicate cut id: ' + cut.id);
    fields.set(cut.id, field);
  }
  for (const change of changes) {
    const field = cutField(change), id = change.id;
    if (Object.keys(change).length !== 2) fail('Change accepts only id and ' + field);
    if (!fields.has(id)) fail('Unknown cut id: ' + id);
    if (edits.has(id)) fail('Duplicate change for ' + id);
    if (fields.get(id) !== field) fail('Cannot change cut type for ' + id);
    edits.set(id, change[field]);
  }
  const changed = [], kept = [], result = structuredClone(cuts);
  for (const cut of result) {
    const id = cut.id, field = fields.get(id);
    if (edits.has(id) && edits.get(id) !== cut[field]) {
      cut[field] = edits.get(id);
      changed.push(id);
    } else kept.push(id);
  }
  return { cuts: result, changed, kept };
}

const micro = value => value == null ? null : units(value);
const credits = value => value === null ? null : value / 1e6;
function add(a, b) {
  if (!Number.isSafeInteger(a + b)) fail('Credit total exceeds safe integer range');
  return a + b;
}

function accountUnits(accounts) {
  checkRecord(accounts, 'accounts');
  const result = new Map();
  for (const [service, account] of Object.entries(accounts)) {
    if (!validID(service)) fail('Invalid account service');
    checkRecord(account, 'account for ' + service, ['spent', 'reserved', 'limit']);
    const spent = micro(account.spent), reserved = micro(account.reserved), limit = micro(account.limit);
    if (spent !== null && reserved !== null) add(spent, reserved);
    result.set(service, { spent, reserved, limit });
  }
  return result;
}

export function quoteSummary(ids, quotes = [], accounts = {}) {
  if (!Array.isArray(ids) || ids.length > 100 || !Array.isArray(quotes)) fail('Invalid quote input');
  const targets = new Set(ids), byID = new Map(), balances = accountUnits(accounts);
  if (targets.size !== ids.length || ![...targets].every(validID)) fail('Invalid or duplicate quote target');
  for (const quote of quotes) {
    checkRecord(quote, 'quote', ['id', 'service', 'credits', 'state']);
    if (!targets.has(quote.id) || byID.has(quote.id)) fail('Unexpected or duplicate quote id');
    if (!validID(quote.service)) fail('Invalid quote service');
    const { state = 'new' } = quote;
    if (!['new', 'reuse', 'reserved', 'uncertain'].includes(state)) fail('Invalid quote state');
    byID.set(quote.id, { service: quote.service, price: micro(quote.credits), state });
  }

  const regenerate = [], reused = [], unknown = [], blocked = [], totals = new Map();
  for (const id of ids) {
    const quote = byID.get(id);
    if (quote?.state === 'reuse') reused.push(id);
    else if (quote?.state !== 'uncertain') regenerate.push(id);
    if (!quote || quote.price === null || quote.state === 'uncertain') {
      unknown.push(id);
      blocked.push(quote?.state === 'uncertain' ? 'Reconcile uncertain outcome for ' + id : 'Missing quote for ' + id);
      if (!quote) continue;
    }
    const { service, state, price } = quote;
    if (!totals.has(service)) totals.set(service, { extra: 0, held: 0, incomplete: false });
    const total = totals.get(service);
    if (price === null || state === 'uncertain') total.incomplete = true;
    else if (state === 'new') total.extra = add(total.extra, price);
    else if (state === 'reserved') total.held = add(total.held, price);
  }

  const costs = {};
  for (const [service, { extra, held, incomplete }] of totals) {
    const { spent = null, reserved = null, limit = null } = balances.get(service) ?? {};
    const complete = spent !== null && reserved !== null && limit !== null;
    const committed = add(add(spent ?? 0, reserved ?? 0), extra);
    if (!complete && (extra || held)) blocked.push('Incomplete budget for ' + service);
    if (reserved !== null && held > reserved) blocked.push('Missing reservation for ' + service);
    if (limit !== null && committed > limit) blocked.push('Budget exceeded for ' + service);
    costs[service] = {
      additional: incomplete ? null : credits(extra),
      spent: credits(spent), reserved: credits(reserved), limit: credits(limit),
      remaining: complete && !incomplete ? credits(limit - committed) : null,
    };
  }
  return { regenerate, reused, unknown, blocked, costs };
}

export function revisionReport({ cuts, changes, quotes, accounts }) {
  const patch = patchCuts(cuts, changes);
  const changed = new Set(patch.changed), targets = [], replace = [];
  for (const cut of patch.cuts) {
    if (changed.has(cut.id)) (Object.hasOwn(cut, 'path') ? replace : targets).push(cut.id);
  }
  return { ...patch, ...quoteSummary(targets, quotes, accounts), replace, generated: false, approval: 'not-requested' };
}
