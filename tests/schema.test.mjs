import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { validateSourcedScenario, listSources, simulate, summarize, analyticEAL } from '../src/engine/index.js';

const DIR = new URL('../data/scenarios/', import.meta.url);
const load = (f) => JSON.parse(readFileSync(new URL(f, DIR)));
const sourced = readdirSync(DIR).filter((f) => f.endsWith('.json') && !f.startsWith('example-'));

const SRC = { type: 'source', publisher: 'P', title: 'T', year: 2025, url: 'https://example.org/x', checked: '2026-11-30', note: 'n' };
const ASM = { type: 'assumption', reason: 'A reason that is long enough to count.' };
const minimal = () => ({
  id: 'm', threatClass: 'ransomware', currency: 'MYR', company: { name: 'Co', staff: 3, basis: ASM },
  frequency: { tef: { min: 1, ml: 2, max: 3, basis: ASM }, vulnerability: { min: 0.1, ml: 0.2, max: 0.3, basis: [SRC, ASM] } },
  primaryLoss: { min: 100, ml: 200, max: 300, basis: SRC },
});
const errorsOf = (s) => {
  try { validateSourcedScenario(s); return []; } catch (e) { return e.details ?? [e.message]; }
};

test('a minimal fully sourced scenario passes', () => {
  assert.deepEqual(errorsOf(minimal()), []);
});

test('a number without a basis is rejected, with its path', () => {
  const s = minimal();
  delete s.primaryLoss.basis;
  assert.ok(errorsOf(s).some((e) => e.startsWith('primaryLoss:') && e.includes('no "basis"')));
  const t = minimal();
  delete t.company.basis;
  assert.ok(errorsOf(t).some((e) => e.startsWith('company:')));
});

test('source entries need publisher, title, year, https url, checked date and note', () => {
  const s = minimal();
  s.primaryLoss.basis = { type: 'source', url: 'http://insecure.example', checked: '30/11/2026', year: 25 };
  const errs = errorsOf(s).join('\n');
  for (const k of ['publisher', 'title', 'note', 'year', 'https', 'checked']) assert.match(errs, new RegExp(k));
});

test('assumptions need a real reason, and unknown basis types are rejected', () => {
  const s = minimal();
  s.frequency.tef.basis = { type: 'assumption', reason: 'guess' };
  s.primaryLoss.basis = { type: 'vibes' };
  const errs = errorsOf(s).join('\n');
  assert.match(errs, /reason/);
  assert.match(errs, /"source" or "assumption"/);
  const t = minimal();
  t.primaryLoss.basis = [];
  assert.match(errorsOf(t).join('\n'), /empty/);
});

test('sourced scenarios must use TEF x vulnerability and MYR', () => {
  const s = minimal();
  s.frequency = { lef: { min: 0.1, ml: 0.2, max: 0.3, basis: ASM } };
  s.currency = 'USD';
  const errs = errorsOf(s).join('\n');
  assert.match(errs, /tef \+ vulnerability/);
  assert.match(errs, /MYR/);
});

test('the illustrative example is not accepted as a sourced scenario', () => {
  assert.notDeepEqual(errorsOf(load('example-ransomware.json')), []);
});

test('there are five sourced scenarios, one per case-study company', () => {
  assert.equal(sourced.length, 5);
  const companies = new Set(sourced.map((f) => load(f).company.name));
  assert.equal(companies.size, 5);
});

for (const f of sourced) {
  test(`${f}: passes strict validation, cites sources, simulation matches analytic EAL`, () => {
    const s = load(f);
    assert.deepEqual(errorsOf(s), []);
    assert.ok(listSources(s).length >= 1, 'at least one public source');
    const sum = summarize(simulate(s, { iterations: 100_000 }));
    const eal = analyticEAL(s);
    assert.ok(Math.abs(sum.meanAnnualLoss - eal) / eal < 0.05, `sim ${sum.meanAnnualLoss} vs analytic ${eal}`);
  });
}

test('every PDPA penalty citation points at the official JPDP reprint of Act 709', () => {
  for (const f of sourced) {
    for (const src of listSources(load(f))) {
      if (/s5\(2\)|s12B|s132/.test(src.note)) assert.match(src.url, /^https:\/\/www\.pdp\.gov\.my\//);
    }
  }
});
