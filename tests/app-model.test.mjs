import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  rm, rmShort, times, years, exceedanceCurve, logTicks, inputRows, describeEstimate, registerTotals, headline, joinAnd, lowerFirst,
} from '../app/js/model.js';

const scenario = JSON.parse(readFileSync(new URL('../data/scenarios/ransomware-accounting-firm.json', import.meta.url)));

test('money and ratio formatting', () => {
  assert.equal(rm(37134.4), 'RM 37,134');
  assert.equal(rmShort(1500), 'RM1.5k');
  assert.equal(rmShort(250000), 'RM250k');
  assert.equal(rmShort(1200000), 'RM1.2M');
  assert.equal(times(7.06), '7.1×');
  assert.equal(times(NaN), 'n/a');
  assert.equal(years(Infinity), 'never');
  assert.equal(years(0.5), '6 months');
  assert.equal(years(2.25), '2.3 years');
});

test('exceedance curve: starts at the share of loss years and falls to zero', () => {
  const losses = Float64Array.from([0, 0, 0, 0, 0, 0, 1000, 2000, 5000, 10000]); // 40% of years have a loss
  const pts = exceedanceCurve(losses, { from: 500, to: 20000, points: 20 });
  assert.equal(pts[0].p, 0.4);
  assert.equal(pts.at(-1).p, 0);
  for (let i = 1; i < pts.length; i++) assert.ok(pts[i].p <= pts[i - 1].p, 'never increases');
});

test('log ticks use 1-2-5 steps inside the range', () => {
  assert.deepEqual(logTicks(1000, 60000), [1000, 2000, 5000, 10000, 20000, 50000]);
});

test('input rows carry every basis entry, and ranges read in plain words', () => {
  const rows = inputRows(scenario);
  assert.equal(rows.length, 5);
  assert.ok(rows.every((r) => r.basis.length > 0));
  assert.equal(describeEstimate('frequency.vulnerability', { min: 0.01, ml: 0.04, max: 0.12 }), '1.0% to 12%, most likely 4.0%');
  assert.match(describeEstimate('secondary.loss', { dist: 'lognormal', p05: 15000, p95: 600000 }), /90% between RM 15,000 and RM 600,000/);
});

test('register totals and portfolio return', () => {
  const t = registerTotals([{ eal: 1000, ealAfter: 200, cost: 100 }, { eal: 500, ealAfter: 300, cost: 100 }]);
  assert.deepEqual(t, { eal: 1500, ealAfter: 500, cost: 200, reduction: 1000, rosi: 4 });
});

test('headline keeps acronyms and states the return in plain words', () => {
  const r = { ealBefore: 38000, p95Before: 250000, ealAfter: 8500, p95After: 29000, annualCost: 3700, rosi: 7.1, paybackYears: 0.2 };
  const lines = headline(scenario, r, ['MFA', 'offline backups']);
  assert.match(lines[0], /ransomware on the office NAS/);
  assert.match(lines[1], /MFA and offline backups/);
  assert.match(lines[2], /RM8\.1 of expected loss/);
  assert.equal(joinAnd(['a', 'b', 'c']), 'a, b and c');
  assert.equal(lowerFirst('PDPA breach'), 'PDPA breach');
  assert.equal(lowerFirst('POS and payments outage'), 'POS and payments outage');
  assert.equal(lowerFirst('Lost laptop'), 'lost laptop');
});

test('routes: bare URL is the homepage, deep links go straight to the dashboard', async () => {
  const { parseHash } = await import('../app/js/model.js');
  for (const h of ['', '#', '#/', '#/home', undefined]) assert.deepEqual(parseHash(h), { view: 'home', id: undefined });
  assert.deepEqual(parseHash('#/overview'), { view: 'overview', id: undefined });
  assert.deepEqual(parseHash('#/scenario/ransomware-accounting-firm'), { view: 'scenario', id: 'ransomware-accounting-firm' });
  assert.deepEqual(parseHash('#/controls/bec-batik-shop'), { view: 'controls', id: 'bec-batik-shop' });
  assert.deepEqual(parseHash('#/report/x'), { view: 'report', id: 'x' });
  assert.deepEqual(parseHash('#/about'), { view: 'about', id: undefined });
  assert.deepEqual(parseHash('#/nonsense'), { view: 'overview', id: undefined });
});
