#!/usr/bin/env node
// Assemble the static dashboard into dist/ (no dependencies).
// Only what the browser needs is published: the app, the engine and one data bundle.
import { cpSync, rmSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateSourcedScenario, validateSourcedControl, validatePlan } from '../src/engine/index.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = join(ROOT, 'dist');
const loadDir = (d) => readdirSync(join(ROOT, d)).filter((f) => f.endsWith('.json')).sort()
  .map((f) => JSON.parse(readFileSync(join(ROOT, d, f), 'utf8')));

const scenarios = loadDir('data/scenarios').filter((s) => !s.id.startsWith('example-')).map(validateSourcedScenario);
const controls = loadDir('data/controls').map(validateSourcedControl);
const plans = loadDir('data/plans').map((p) => validatePlan(p, { scenarioIds: scenarios.map((s) => s.id), controls }));

rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'data'), { recursive: true });
const skip = (p) => !p.endsWith('.DS_Store');
cpSync(join(ROOT, 'app'), OUT, { recursive: true, filter: skip });
cpSync(join(ROOT, 'src/engine'), join(OUT, 'engine'), { recursive: true, filter: skip });
cpSync(join(ROOT, 'deploy/_headers'), join(OUT, '_headers'));
writeFileSync(join(OUT, 'data/bundle.json'), JSON.stringify({ scenarios, controls, plans }));
console.log(`built dist/ (${scenarios.length} scenarios, ${controls.length} controls, ${plans.length} plans)`);
