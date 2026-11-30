#!/usr/bin/env node
// Before/after risk and return on security investment for every company plan.
//   node tools/roi.mjs [--iterations N] [--seed S] [--json] [--rank] [--crosscheck]
//     --rank        also rank every applicable control on its own, by ROSI
//     --crosscheck  run tools/crosscheck.py on each treated plan (numpy applies the controls itself)
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import {
  compare, roiSummary, appliesTo, validateSourcedScenario, validateSourcedControl, validatePlan,
} from '../src/engine/index.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : dflt;
};
const loadDir = (d) => readdirSync(join(ROOT, d)).filter((f) => f.endsWith('.json')).sort()
  .map((f) => JSON.parse(readFileSync(join(ROOT, d, f), 'utf8')));

const scenarios = loadDir('data/scenarios').filter((s) => !s.id.startsWith('example-')).map(validateSourcedScenario);
const controls = loadDir('data/controls').map(validateSourcedControl);
const byId = Object.fromEntries(controls.map((c) => [c.id, c]));
const plans = loadDir('data/plans').map((p) => validatePlan(p, { scenarioIds: scenarios.map((s) => s.id), controls }));
const iterations = opt('iterations', 100000);
const seed = opt('seed', 20261130);

const results = plans.map((plan) => {
  const s = scenarios.find((x) => x.id === plan.scenario);
  const set = plan.recommended.map((id) => byId[id]);
  const run = (cs) => roiSummary(compare(s, cs, { iterations, seed, users: plan.users }));
  const ranking = args.includes('--rank')
    ? controls.filter((c) => appliesTo(s, c)).map((c) => ({ control: c.id, ...run([c]) })).sort((a, b) => b.rosi - a.rosi)
    : undefined;
  return { plan: plan.id, company: s.company.name, scenario: s.id, users: plan.users, ...run(set), ranking };
});

const rm = (v) => Math.round(v).toLocaleString('en-MY');
const x = (v) => (Number.isFinite(v) ? `${v.toFixed(1)}x` : 'n/a');
const yrs = (v) => (Number.isFinite(v) ? (v < 0.1 ? '<0.1 yr' : `${v.toFixed(1)} yr`) : 'never');
function table(head, body, leftCols = 1) {
  const w = head.map((h, i) => Math.max(h.length, ...body.map((b) => b[i].length)));
  const line = (cells) => cells.map((c, i) => (i < leftCols ? c.padEnd(w[i]) : c.padStart(w[i]))).join('  ');
  console.log(line(head));
  console.log(w.map((n) => '-'.repeat(n)).join('  '));
  body.forEach((b) => console.log(line(b)));
}

if (args.includes('--json')) {
  console.log(JSON.stringify(results, null, 2));
} else {
  console.log(`Recommended control set per company (${iterations.toLocaleString()} paired years, seed ${seed})\n`);
  table(['Company', 'Controls', 'Cost/yr', 'EAL before', 'EAL after', 'Reduction', 'P95 before', 'P95 after', 'ROSI', 'Payback', 'Pays in a year'],
    results.map((r) => [r.company.replace(' (fictional)', ''), r.controls.join(' + '), rm(r.annualCost), rm(r.ealBefore), rm(r.ealAfter),
      rm(r.riskReduction), rm(r.p95Before), rm(r.p95After), x(r.rosi), yrs(r.paybackYears), `${(r.chancePaysForItself * 100).toFixed(0)}%`]), 2);
  console.log('\nAll amounts in RM. ROSI = (reduction - cost) / cost. "Pays in a year" = share of years where the loss avoided is at least that year\'s cost.');
  console.log('Per-year avoided loss (P10 / P50 / P90): most years nothing happens, so P50 is usually 0; the value shows up in bad years.');
  for (const r of results) console.log(`  ${r.company.replace(' (fictional)', '').padEnd(24)} ${rm(r.benefit.p10)} / ${rm(r.benefit.p50)} / ${rm(r.benefit.p90)}`);
  for (const r of results.filter((q) => q.ranking)) {
    console.log(`\n${r.company.replace(' (fictional)', '')}: each control on its own, ranked by ROSI`);
    table(['Control', 'Cost/yr', 'Reduction', 'ROSI'], r.ranking.map((c) => [c.control, rm(c.annualCost), rm(c.riskReduction), x(c.rosi)]));
  }
}

if (args.includes('--crosscheck')) {
  let failed = false;
  for (const plan of plans) {
    const res = spawnSync(join(ROOT, '.venv/bin/python'), ['-I', join(ROOT, 'tools/crosscheck.py'),
      join(ROOT, 'data/scenarios', `${plan.scenario}.json`), '--controls', plan.recommended.join(',')], { encoding: 'utf8' });
    const ok = res.status === 0;
    failed ||= !ok;
    console.log(`crosscheck treated ${plan.id.padEnd(26)} ${ok ? 'PASS' : 'FAIL'}`);
    if (!ok) console.log(res.stdout + res.stderr);
  }
  process.exit(failed ? 1 : 0);
}
