import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  applyControls, compare, roiSummary, rosi, paybackYears, poissonInverse, simulate, summarize, analyticEAL,
  validateControl, validateSourcedControl, validatePlan, appliesTo, meanAnnualCost,
} from '../src/engine/index.js';

const loadDir = (d) => readdirSync(new URL(`../${d}/`, import.meta.url)).filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(new URL(`../${d}/${f}`, import.meta.url))));
const library = loadDir('data/controls');
const scenarios = loadDir('data/scenarios').filter((s) => !s.id.startsWith('example-'));
const plans = loadDir('data/plans');

const ASM = { type: 'assumption', reason: 'A reason that is long enough to count.' };
const base = {
  id: 'b', threatClass: 'ransomware', company: { staff: 5 },
  frequency: { tef: { min: 2, ml: 4, max: 8 }, vulnerability: { min: 0.05, ml: 0.1, max: 0.2 } },
  primaryLoss: { min: 1000, ml: 5000, max: 20000 },
  secondary: { probability: { min: 0.2, ml: 0.3, max: 0.5 }, loss: { dist: 'lognormal', p05: 2000, p95: 80000 } },
};
const control = (effects, cost = {}) => ({
  id: 'c', name: 'C', description: 'test control',
  cost: {
    upfront: { min: 300, ml: 300, max: 300, basis: ASM }, amortiseYears: { value: 3, basis: ASM },
    running: { min: 100, ml: 100, max: 100, basis: ASM }, ...cost,
  },
  effects: effects.map((e) => ({ threats: ['ransomware'], ...e })),
});
const fixed = (v) => ({ min: v, ml: v, max: v, basis: ASM });

test('a control with zero effect gives identical before and after results', () => {
  const c = control([{ target: 'frequency.vulnerability', reduction: fixed(0) }, { target: 'secondary.loss', reduction: fixed(0) }]);
  const cmp = compare(base, [c], { iterations: 20000 });
  assert.deepEqual([...cmp.treated], [...cmp.baseline]);
  const r = roiSummary(cmp);
  assert.equal(r.riskReduction, 0);
  assert.equal(r.p95Reduction, 0);
});

test('a 100% vulnerability reduction means zero loss in every year', () => {
  const c = control([{ target: 'frequency.vulnerability', reduction: fixed(1) }]);
  const cmp = compare(base, [c], { iterations: 20000 });
  assert.ok(cmp.treated.every((v) => v === 0));
  assert.ok(cmp.baseline.some((v) => v > 0));
  assert.equal(summarize(simulate(applyControls(base, [c]), { iterations: 20000 })).meanAnnualLoss, 0);
});

test('applyControls is pure: inputs are not mutated', () => {
  const s = structuredClone(base);
  const c = control([{ target: 'primaryLoss', reduction: { min: 0.2, ml: 0.4, max: 0.6, basis: ASM } }]);
  const before = JSON.stringify([s, c]);
  const treated = applyControls(s, [c]);
  assert.equal(JSON.stringify([s, c]), before);
  assert.notEqual(treated, s);
  assert.equal(treated.treatments.length, 1);
  assert.equal(s.treatments, undefined);
  compare(s, [c], { iterations: 1000 });
  assert.equal(JSON.stringify([s, c]), before);
});

test('ROSI and payback formulas on known numbers', () => {
  assert.equal(rosi(37000, 8000), 3.625);
  assert.equal(rosi(5000, 10000), -0.5);
  assert.ok(Number.isNaN(rosi(100, 0)));
  assert.equal(paybackYears(6000, 5000, 2000), 2);
  assert.equal(paybackYears(6000, 1000, 2000), Infinity);
});

test('roiSummary on fixed inputs: cost, ROSI and pays-for-itself share', () => {
  // Constant inputs: 2 events a year on average at RM1,000 each; the control halves the loss,
  // so it avoids about RM1,000 a year for RM200 a year.
  const s = { id: 'k', threatClass: 'ransomware', frequency: { lef: { min: 2, ml: 2, max: 2 } }, primaryLoss: { min: 1000, ml: 1000, max: 1000 } };
  const c = control([{ target: 'primaryLoss', reduction: fixed(0.5) }]);
  const r = roiSummary(compare(s, [c], { iterations: 50000 }));
  assert.equal(r.annualCost, 200); // 300/3 + 100
  assert.ok(Math.abs(r.riskReduction - 1000) / 1000 < 0.02, `reduction ${r.riskReduction}`);
  assert.ok(Math.abs(r.rosi - 4) < 0.1);
  assert.ok(Math.abs(r.paybackYears - 300 / (r.riskReduction - 100)) < 1e-9);
});

test('paired comparison: treated loss never exceeds baseline in any year, and means match the formula', () => {
  const c = control([
    { target: 'frequency.tef', reduction: { min: 0.1, ml: 0.3, max: 0.5, basis: ASM } },
    { target: 'secondary.probability', reduction: { min: 0.2, ml: 0.5, max: 0.8, basis: ASM } },
    { target: 'secondary.loss', reduction: { min: 0, ml: 0.3, max: 0.6, basis: ASM } },
  ]);
  const cmp = compare(base, [c], { iterations: 200000 });
  for (let i = 0; i < cmp.iterations; i++) assert.ok(cmp.treated[i] <= cmp.baseline[i] + 1e-9);
  const r = roiSummary(cmp);
  assert.ok(Math.abs(r.ealBefore - cmp.analytic.baselineEAL) / cmp.analytic.baselineEAL < 0.04);
  assert.ok(Math.abs(r.ealAfter - cmp.analytic.treatedEAL) / cmp.analytic.treatedEAL < 0.04);
  // the unpaired simulator on the treated scenario agrees too
  const sim = summarize(simulate(applyControls(base, [c]), { iterations: 200000 }));
  assert.ok(Math.abs(sim.meanAnnualLoss - analyticEAL(applyControls(base, [c]))) / sim.meanAnnualLoss < 0.04);
});

test('effects only apply to their threat class', () => {
  const c = control([{ target: 'frequency.vulnerability', reduction: fixed(1), threats: ['outage'] }]);
  assert.equal(appliesTo(base, c), false);
  assert.equal(applyControls(base, [c]).treatments.length, 0);
});

test('inverse Poisson: right mean, and a lower rate never gives more events for the same draw', () => {
  let sum = 0;
  const N = 20000;
  for (let i = 0; i < N; i++) sum += poissonInverse(3.5, (i + 0.5) / N);
  assert.ok(Math.abs(sum / N - 3.5) < 0.01);
  for (const u of [0.01, 0.3, 0.7, 0.999]) assert.ok(poissonInverse(1.2, u) <= poissonInverse(4.8, u));
  assert.throws(() => poissonInverse(5000, 0.5), /between 0 and/);
});

test('per-user costs scale with headcount', () => {
  const c = control([{ target: 'primaryLoss', reduction: fixed(0.1) }], { perUserRunning: fixed(150) });
  assert.equal(meanAnnualCost([c], 1), 350);
  assert.equal(meanAnnualCost([c], 10), 1700);
});

test('malformed controls are rejected', () => {
  assert.throws(() => validateControl(control([{ target: 'nope', reduction: fixed(0.1) }])), /target must be/);
  assert.throws(() => validateControl(control([{ target: 'primaryLoss', reduction: fixed(1.5) }])), /cannot exceed 1/);
  assert.throws(() => validateControl(control([{ target: 'primaryLoss', reduction: fixed(0.1), threats: ['aliens'] }])), /threats/);
  assert.throws(() => validateControl({ ...control([]), effects: [] }), /non-empty/);
});

test('schema rejects a control cost or effect without a basis', () => {
  const c = control([{ target: 'primaryLoss', reduction: fixed(0.2) }]);
  assert.doesNotThrow(() => validateSourcedControl(c));
  const noCostBasis = structuredClone(c);
  delete noCostBasis.cost.running.basis;
  assert.throws(() => validateSourcedControl(noCostBasis), /cost\.running: has numbers but no "basis"/);
  const noEffectBasis = structuredClone(c);
  delete noEffectBasis.effects[0].reduction.basis;
  assert.throws(() => validateSourcedControl(noEffectBasis), /effects\[0\]\.reduction/);
});

test('control library: 8 to 12 controls, all sourced, each used by at least one scenario', () => {
  assert.ok(library.length >= 8 && library.length <= 12, `${library.length} controls`);
  for (const c of library) {
    assert.doesNotThrow(() => validateSourcedControl(c), c.id);
    assert.ok(scenarios.some((s) => appliesTo(s, c)), `${c.id} applies to no scenario`);
  }
});

test('one valid plan per scenario, and every recommended control has an effect there', () => {
  assert.deepEqual(plans.map((p) => p.scenario).sort(), scenarios.map((s) => s.id).sort());
  for (const p of plans) {
    validatePlan(p, { scenarioIds: scenarios.map((s) => s.id), controls: library });
    const s = scenarios.find((x) => x.id === p.scenario);
    for (const id of p.recommended) assert.ok(appliesTo(s, library.find((c) => c.id === id)), `${p.id}: ${id}`);
  }
  assert.throws(() => validatePlan({ ...plans[0], recommended: ['ghost'] }, { scenarioIds: scenarios.map((s) => s.id), controls: library }), /unknown control/);
});
