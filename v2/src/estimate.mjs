import { budgetView } from './budget.mjs';
import { quoteSummary } from './revision-report.mjs';

// The reservation id is the actual material key, never its position or display id.
export function taskQuote(task, state) {
  const { service, credits } = task.quote;
  const entry = state.ledger.entries.find(e => e.id === task.key);
  const job = state.jobs[task.key];
  let status = 'uncertain';
  if (!entry && !job) status = 'new';
  else if (entry?.service === service && entry.credits === credits) {
    if (entry.status === 'settled' && job?.status === 'done') status = 'reuse';
    if (entry.status === 'reserved' && !job) status = 'reserved';
  }
  return { id: task.id, service, credits, state: status };
}

export function creditAccounts(plan, state) {
  const ledger = budgetView(state.ledger);
  return Object.fromEntries(plan.tasks.map(({ quote: { service } }) => [service, {
    spent: 0, reserved: 0, ...(Object.hasOwn(ledger, service) ? ledger[service] : {}),
    limit: Object.hasOwn(plan.budget, service) ? plan.budget[service] : 0
  }]));
}

export function estimateGeneration(plan, state) {
  return quoteSummary(plan.tasks.map(t => t.id), plan.tasks.map(t => taskQuote(t, state)),
    creditAccounts(plan, state));
}
