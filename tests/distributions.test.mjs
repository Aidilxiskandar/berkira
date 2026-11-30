import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createRng, samplePert, sampleLognormal, samplePoisson, sampleBeta, pertParams, lognormalParams,
} from '../src/engine/index.js';

const N = 100_000;
const draw = (fn, n = N) => {
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = fn();
  return out;
};
const avg = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const variance = (a) => {
  const m = avg(a);
  return a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1);
};
const close = (actual, expected, relTol, msg) =>
  assert.ok(Math.abs(actual - expected) <= Math.abs(expected) * relTol, `${msg}: got ${actual}, expected ~${expected}`);

test('same seed gives identical sequences; different seeds differ', () => {
  const a = createRng(42);
  const b = createRng(42);
  const c = createRng(43);
  const seqA = Array.from({ length: 5 }, () => a.random());
  const seqB = Array.from({ length: 5 }, () => b.random());
  const seqC = Array.from({ length: 5 }, () => c.random());
  assert.deepEqual(seqA, seqB);
  assert.notDeepEqual(seqA, seqC);
});

test('uniform draws stay in [0,1) with mean ~0.5', () => {
  const rng = createRng(1);
  const xs = draw(() => rng.random());
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  close(avg(xs), 0.5, 0.01, 'uniform mean');
});

test('normal draws have mean ~0 and variance ~1', () => {
  const rng = createRng(2);
  const xs = draw(() => rng.normal());
  assert.ok(Math.abs(avg(xs)) < 0.01);
  close(variance(xs), 1, 0.02, 'normal variance');
});

test('beta(2,5) has the textbook mean 2/7', () => {
  const rng = createRng(3);
  close(avg(draw(() => sampleBeta(rng, 2, 5))), 2 / 7, 0.01, 'beta mean');
});

test('PERT mean matches (min + 4*ml + max) / 6 and stays within bounds', () => {
  const est = { min: 10_000, ml: 50_000, max: 400_000 };
  const rng = createRng(4);
  const xs = draw(() => samplePert(rng, est));
  assert.ok(xs.every((x) => x >= est.min && x <= est.max));
  const expected = (10_000 + 4 * 50_000 + 400_000) / 6;
  assert.equal(pertParams(est).mean, expected);
  close(avg(xs), expected, 0.01, 'PERT mean');
});

test('PERT with min == max is a constant', () => {
  const rng = createRng(5);
  assert.equal(samplePert(rng, { min: 7, ml: 7, max: 7 }), 7);
});

test('PERT with ml at an edge still works (alpha or beta = 1)', () => {
  const rng = createRng(6);
  const xs = draw(() => samplePert(rng, { min: 0, ml: 0, max: 1 }), 20_000);
  close(avg(xs), 1 / 6, 0.03, 'edge PERT mean');
});

test('lognormal: about 90% of draws land inside the given p05..p95', () => {
  const est = { dist: 'lognormal', p05: 20_000, p95: 500_000 };
  const rng = createRng(7);
  const xs = draw(() => sampleLognormal(rng, est));
  const inside = xs.filter((x) => x >= est.p05 && x <= est.p95).length / xs.length;
  assert.ok(Math.abs(inside - 0.9) < 0.005, `coverage ${inside}`);
  close(avg(xs), lognormalParams(est).mean, 0.03, 'lognormal mean');
});

for (const lambda of [0.2, 3, 45, 400]) {
  test(`Poisson(${lambda}) has mean and variance ~lambda`, () => {
    const rng = createRng(8);
    const xs = draw(() => samplePoisson(rng, lambda), 50_000);
    assert.ok(xs.every((x) => Number.isInteger(x) && x >= 0));
    close(avg(xs), lambda, 0.02, 'Poisson mean');
    close(variance(xs), lambda, 0.05, 'Poisson variance');
  });
}

test('Poisson(0) is always 0', () => {
  assert.equal(samplePoisson(createRng(9), 0), 0);
});
