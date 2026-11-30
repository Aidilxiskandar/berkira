#!/usr/bin/env node
// Run a scenario from the command line.
//   node tools/run.mjs data/scenarios/example-ransomware.json [--iterations N] [--seed S] [--json] [--controls id,id]
// --controls applies controls from data/controls/<id>.json before simulating.
import { readFileSync } from 'node:fs';
import { simulate, summarize, analyticEAL, applyControls } from '../src/engine/index.js';

const args = process.argv.slice(2);
const ci = args.indexOf('--controls');
const controlIds = ci >= 0 ? args[ci + 1].split(',').filter(Boolean) : [];
const file = args.find((a, i) => !a.startsWith('--') && !/^\d+$/.test(a) && !(ci >= 0 && i === ci + 1));
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : undefined;
};
if (!file) {
  console.error('usage: node tools/run.mjs <scenario.json> [--iterations N] [--seed S] [--json]');
  process.exit(2);
}

const base = JSON.parse(readFileSync(file, 'utf8'));
const controls = controlIds.map((id) => JSON.parse(readFileSync(new URL(`../data/controls/${id}.json`, import.meta.url), 'utf8')));
const scenario = controls.length ? applyControls(base, controls) : base;
const summary = { ...summarize(simulate(scenario, { iterations: opt('iterations'), seed: opt('seed') })), analyticEAL: analyticEAL(scenario) };

if (args.includes('--json')) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  const rm = (v) => `RM ${Math.round(v).toLocaleString('en-MY')}`;
  console.log(`${scenario.name ?? scenario.id}  (${summary.iterations.toLocaleString()} simulated years, seed ${summary.seed})`);
  console.log(`  Expected annual loss   ${rm(summary.meanAnnualLoss)}   (analytic ${rm(summary.analyticEAL)})`);
  console.log(`  Chance of any loss     ${(summary.probabilityOfAnyLoss * 100).toFixed(1)}% of years`);
  console.log(`  Median year            ${rm(summary.p50)}`);
  console.log(`  1-in-10 bad year (P90) ${rm(summary.p90)}`);
  console.log(`  1-in-20 bad year (P95) ${rm(summary.p95)}`);
  console.log(`  1-in-100 year (P99)    ${rm(summary.p99)}`);
}
