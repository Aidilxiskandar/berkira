// Pure helpers for the dashboard: no DOM, so they run under `npm test` too.

export const rm = (v) => `RM ${Math.round(v).toLocaleString('en-MY')}`;
export const rmShort = (v) => {
  const a = Math.abs(v);
  if (a >= 1e6) return `RM${(v / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  if (a >= 1e3) return `RM${(v / 1e3).toFixed(a >= 1e4 ? 0 : 1)}k`;
  return `RM${Math.round(v)}`;
};
export const pct = (v, digits = 0) => `${(v * 100).toFixed(digits)}%`;
export const times = (v) => (Number.isFinite(v) ? `${v.toFixed(1)}×` : 'n/a');
export const years = (v) => (!Number.isFinite(v) ? 'never' : v < 0.1 ? 'under 1 month' : v < 1 ? `${Math.round(v * 12)} months` : `${v.toFixed(1)} years`);
export const shortName = (company) => company.name.replace(' (fictional)', '');

const LABELS = {
  'frequency.tef': 'Attempts per year (TEF)',
  'frequency.vulnerability': 'Chance an attempt succeeds',
  primaryLoss: 'Direct loss per event',
  'secondary.probability': 'Chance outsiders react',
  'secondary.loss': 'Cost when they do',
};
export const targetLabel = (t) => LABELS[t] ?? t;

/** Human-readable range for an estimate. */
export function describeEstimate(target, est) {
  const isShare = target === 'frequency.vulnerability' || target === 'secondary.probability';
  const f = isShare ? (v) => pct(v, v < 0.1 ? 1 : 0) : target === 'frequency.tef' ? (v) => String(v) : rm;
  if (est.dist === 'lognormal') return `90% between ${f(est.p05)} and ${f(est.p95)} (long tail)`;
  return `${f(est.min)} to ${f(est.max)}, most likely ${f(est.ml)}`;
}

/** The scenario's inputs as rows: what, range, and where each number comes from. */
export function inputRows(s) {
  const rows = [
    ['frequency.tef', s.frequency.tef],
    ['frequency.vulnerability', s.frequency.vulnerability],
    ['primaryLoss', s.primaryLoss],
  ];
  if (s.secondary) rows.push(['secondary.probability', s.secondary.probability], ['secondary.loss', s.secondary.loss]);
  return rows.map(([target, est]) => ({
    target, label: targetLabel(target), range: describeEstimate(target, est),
    basis: (Array.isArray(est.basis) ? est.basis : [est.basis]).filter(Boolean),
  }));
}

/**
 * Loss exceedance curve on a log-spaced grid: for each amount, the share of
 * simulated years whose loss is bigger. `sortedLosses` must be ascending.
 */
export function exceedanceCurve(sortedLosses, { points = 60, from, to } = {}) {
  const n = sortedLosses.length;
  const positive = sortedLosses.find((v) => v > 0);
  const lo = Math.max(1, from ?? (positive ?? 1));
  const hi = Math.max(lo * 10, to ?? sortedLosses[Math.floor(n * 0.999)] ?? lo * 10);
  const out = [];
  let idx = 0;
  for (let i = 0; i < points; i++) {
    const x = lo * (hi / lo) ** (i / (points - 1));
    while (idx < n && sortedLosses[idx] <= x) idx++;
    out.push({ x, p: (n - idx) / n });
  }
  return out;
}

/** "Nice" log-axis ticks (1, 2, 5 x 10^k) between lo and hi. */
export function logTicks(lo, hi) {
  const ticks = [];
  for (let k = Math.floor(Math.log10(lo)); k <= Math.ceil(Math.log10(hi)); k++) {
    for (const m of [1, 2, 5]) {
      const v = m * 10 ** k;
      if (v >= lo && v <= hi) ticks.push(v);
    }
  }
  return ticks;
}

/** One row of the risk register. */
export function registerRow(scenario, plan, r) {
  return {
    scenarioId: scenario.id, company: shortName(scenario.company), threat: scenario.name.replace(/ \(.*\)$/, ''),
    eal: r.ealBefore, p95: r.p95Before, controls: plan.recommended, cost: r.annualCost,
    ealAfter: r.ealAfter, p95After: r.p95After, rosi: r.rosi,
  };
}

/** Totals across the register (assumes scenarios are independent; see methodology). */
export function registerTotals(rows) {
  const sum = (k) => rows.reduce((t, r) => t + r[k], 0);
  const eal = sum('eal');
  const ealAfter = sum('ealAfter');
  const cost = sum('cost');
  return { eal, ealAfter, cost, reduction: eal - ealAfter, rosi: cost > 0 ? (eal - ealAfter - cost) / cost : NaN };
}

/** The executive summary in plain sentences. */
export function headline(scenario, r, controlNames) {
  const who = shortName(scenario.company);
  const what = lowerFirst(scenario.name.replace(/ \(.*\)$/, ''));
  const lines = [
    `${who}: ${what} is expected to cost about ${rm(r.ealBefore)} a year on average. In a bad year (1 in 20) it could cost ${rm(r.p95Before)} or more.`,
  ];
  if (controlNames.length) {
    lines.push(`Spending about ${rm(r.annualCost)} a year on ${joinAnd(controlNames)} cuts the expected loss to ${rm(r.ealAfter)} and the 1-in-20 year to ${rm(r.p95After)}.`);
    lines.push(r.rosi >= 0
      ? `Each RM1 spent avoids about RM${(r.rosi + 1).toFixed(1)} of expected loss (a return of ${times(r.rosi)}). The upfront cost is earned back in ${years(r.paybackYears)}.`
      : `On average these controls cost more than the loss they avoid (return ${times(r.rosi)}). Consider them only for reasons this model does not capture.`);
  }
  return lines;
}

/** Lower-case the first letter of a sentence fragment, unless it starts an acronym (POS, PDPA). */
export const lowerFirst = (s) => (/^[A-Z][A-Z]/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

export function joinAnd(items) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export const DASHBOARD_VIEWS = ['overview', 'scenario', 'controls', 'report', 'about'];

/**
 * Hash → route. An empty hash, '#' or '#/' is the homepage; '#/home' too.
 * Every dashboard deep link (#/overview, #/scenario/<id>, ...) goes straight to the dashboard,
 * and an unknown view falls back to the risk register, as before.
 */
export function parseHash(hash) {
  const [, view = '', id] = String(hash ?? '').replace(/^#/, '').split('/');
  if (view === '' || view === 'home') return { view: 'home', id: undefined };
  return { view: DASHBOARD_VIEWS.includes(view) ? view : 'overview', id };
}
