#!/usr/bin/env node
// Validate and simulate every sourced scenario in data/scenarios, then print one table.
//   node tools/run-all.mjs [--iterations N] [--seed S] [--json] [--crosscheck]
// Files whose id starts with "example-" are illustrative engine fixtures and are skipped.
// --crosscheck also runs tools/crosscheck.py on each scenario and fails if any metric disagrees.
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { simulate, summarize, analyticEAL, validateSourcedScenario, listSources } from '../src/engine/index.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIR = join(ROOT, 'data/scenarios');
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : undefined;
};

const files = readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();
const rows = [];
let failed = false;
for (const f of files) {
  const s = JSON.parse(readFileSync(join(DIR, f), 'utf8'));
  if (s.id.startsWith('example-')) continue;
  try {
    validateSourcedScenario(s);
  } catch (e) {
    console.error(`${f}: ${e.message}`);
    failed = true;
    continue;
  }
  const sum = summarize(simulate(s, { iterations: opt('iterations'), seed: opt('seed') }));
  const sources = listSources(s).length;
  rows.push({ file: f, id: s.id, company: s.company.name, ...sum, analyticEAL: analyticEAL(s), sources });
}

if (args.includes('--json')) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  const rm = (v) => Math.round(v).toLocaleString('en-MY');
  const head = ['Scenario', 'Company', 'EAL (RM)', 'Any loss', 'P90 (RM)', 'P95 (RM)', 'P99 (RM)', 'Sources'];
  const body = rows.map((r) => [r.id, r.company.replace(' (fictional)', ''), rm(r.meanAnnualLoss),
    `${(r.probabilityOfAnyLoss * 100).toFixed(1)}%`, rm(r.p90), rm(r.p95), rm(r.p99), String(r.sources)]);
  const w = head.map((h, i) => Math.max(h.length, ...body.map((b) => b[i].length)));
  const line = (cells) => cells.map((c, i) => (i < 2 ? c.padEnd(w[i]) : c.padStart(w[i]))).join('  ');
  console.log(line(head));
  console.log(w.map((n) => '-'.repeat(n)).join('  '));
  body.forEach((b) => console.log(line(b)));
  console.log(`\n${rows[0]?.iterations.toLocaleString() ?? 0} simulated years each, seed ${rows[0]?.seed}. EAL = expected annual loss.`);
}

if (args.includes('--crosscheck')) {
  const py = join(ROOT, '.venv/bin/python');
  for (const r of rows) {
    const res = spawnSync(py, ['-I', join(ROOT, 'tools/crosscheck.py'), join(DIR, r.file)], { encoding: 'utf8' });
    const ok = res.status === 0;
    failed ||= !ok;
    console.log(`crosscheck ${r.id.padEnd(30)} ${ok ? 'PASS' : 'FAIL'}`);
    if (!ok) console.log(res.stdout + res.stderr);
  }
}
process.exit(failed ? 1 : 0);
