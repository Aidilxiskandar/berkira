import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  simulate, summarize, analyticEAL, validateScenario, probabilityExceeding,
  percentileSorted, sorted, lossExceedanceCurve,
} from '../src/engine/index.js';

const example = JSON.parse(readFileSync(new URL('../data/scenarios/example-ransomware.json', import.meta.url)));

const simple = {
  id: 'simple',
  frequency: { lef: { min: 2, ml: 2, max: 2 } },
  primaryLoss: { min: 1000, ml: 1000, max: 1000 },
};

test('constant inputs: mean annual loss = rate x cost', () => {
  const s = summarize(simulate(simple, { iterations: 50_000 }));
  assert.ok(Math.abs(s.meanAnnualLoss - 2000) / 2000 < 0.02, `mean ${s.meanAnnualLoss}`);
  assert.ok(Math.abs(s.meanEvents - 2) < 0.03);
});

test('simulated mean agrees with the analytic expected annual loss (example scenario)', () => {
  const s = summarize(simulate(example, { iterations: 100_000 }));
  const eal = analyticEAL(example);
  assert.ok(Math.abs(s.meanAnnualLoss - eal) / eal < 0.03, `sim ${s.meanAnnualLoss} vs analytic ${eal}`);
  assert.ok(Math.abs(s.meanPrimary + s.meanSecondary - s.meanAnnualLoss) < 1e-6 * s.meanAnnualLoss);
});

test('TEF x vulnerability form gives the same EAL as an equivalent LEF', () => {
  const a = {
    id: 'a',
    frequency: { tef: { min: 10, ml: 10, max: 10 }, vulnerability: { min: 0.3, ml: 0.3, max: 0.3 } },
    primaryLoss: { min: 500, ml: 500, max: 500 },
  };
  assert.equal(analyticEAL(a), 1500);
  const s = summarize(simulate(a, { iterations: 50_000 }));
  assert.ok(Math.abs(s.meanAnnualLoss - 1500) / 1500 < 0.02);
});

test('secondary loss with probability 1 always applies; 0 never does', () => {
  const always = { ...simple, id: 'always', secondary: { probability: { min: 1, ml: 1, max: 1 }, loss: { min: 300, ml: 300, max: 300 } } };
  const never = { ...simple, id: 'never', secondary: { probability: { min: 0, ml: 0, max: 0 }, loss: { min: 300, ml: 300, max: 300 } } };
  const r1 = simulate(always, { iterations: 2000 });
  const r0 = simulate(never, { iterations: 2000 });
  for (let i = 0; i < 2000; i++) {
    assert.equal(r1.secondary[i], r1.events[i] * 300);
    assert.equal(r0.secondary[i], 0);
  }
});

test('same seed reproduces results exactly; a new seed changes them', () => {
  const a = simulate(example, { iterations: 1000, seed: 7 });
  const b = simulate(example, { iterations: 1000, seed: 7 });
  const c = simulate(example, { iterations: 1000, seed: 8 });
  assert.deepEqual(a.annualLoss, b.annualLoss);
  assert.notDeepEqual(a.annualLoss, c.annualLoss);
});

test('percentiles are ordered and the exceedance curve never rises', () => {
  const r = simulate(example, { iterations: 20_000 });
  const s = summarize(r);
  assert.ok(s.p10 <= s.p50 && s.p50 <= s.p90 && s.p90 <= s.p95 && s.p95 <= s.p99 && s.p99 <= s.max);
  const curve = lossExceedanceCurve(r.annualLoss);
  for (let i = 1; i < curve.length; i++) assert.ok(curve[i].probability <= curve[i - 1].probability);
  assert.ok(Math.abs(curve[0].probability - probabilityExceeding(r.annualLoss, curve[0].loss)) < 1e-12);
});

test('stats helpers on a tiny known array', () => {
  const s = sorted([4, 1, 3, 2]);
  assert.deepEqual(Array.from(s), [1, 2, 3, 4]);
  assert.equal(percentileSorted(s, 50), 2.5);
  assert.equal(percentileSorted(s, 0), 1);
  assert.equal(percentileSorted(s, 100), 4);
  assert.equal(probabilityExceeding([0, 0, 5, 10], 0), 0.5);
});

test('validation rejects bad input with readable messages', () => {
  const bad = (patch, re) => assert.throws(() => validateScenario({ ...simple, ...patch }), re);
  bad({ id: undefined }, /id is required/);
  bad({ primaryLoss: { min: 10, ml: 5, max: 20 } }, /min <= ml <= max/);
  bad({ primaryLoss: { min: -1, ml: 5, max: 20 } }, /cannot be negative/);
  bad({ primaryLoss: { min: 1, ml: 'x', max: 2 } }, /must all be numbers/);
  bad({ frequency: { tef: { min: 1, ml: 2, max: 3 }, vulnerability: { min: 0.1, ml: 0.5, max: 1.5 } } }, /cannot exceed 1/);
  bad({ frequency: { lef: { min: 1, ml: 1, max: 1 }, tef: { min: 1, ml: 1, max: 1 } } }, /not both/);
  bad({ frequency: { lef: { min: 1, ml: 1, max: 50_000 } } }, /outside this model's range/);
  bad({ primaryLoss: { dist: 'lognormal', p05: 100, p95: 50 } }, /0 < p05 < p95/);
  assert.throws(() => simulate(simple, { iterations: 0 }), /iterations/);
});

test('lognormal loss input is accepted end to end', () => {
  const s = { ...simple, id: 'ln', primaryLoss: { dist: 'lognormal', p05: 1000, p95: 100_000 } };
  const sum = summarize(simulate(s, { iterations: 50_000 }));
  const eal = analyticEAL(s);
  assert.ok(Math.abs(sum.meanAnnualLoss - eal) / eal < 0.05, `sim ${sum.meanAnnualLoss} vs ${eal}`);
});
