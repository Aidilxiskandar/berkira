// Security controls and how they change a scenario (ADR 0003).
//
// A control has an annual cost and a list of effects. Each effect names a
// threat class it works against, a part of the scenario it reduces, and how
// much, as an uncertain range:
//
//   { "threats": ["ransomware"], "target": "frequency.vulnerability",
//     "reduction": { "min": 0.3, "ml": 0.5, "max": 0.7, "basis": ... } }
//
// means "multiply vulnerability by (1 - r), with r drawn between 30% and 70%".
// r is drawn once per simulated year, so a control can have a good or a bad year.
//
// Annual cost = upfront / amortiseYears + running + perUserRunning x users.

import { createRng } from './rng.js';
import { sample, meanOf } from './distributions.js';
import { TARGETS, drawMultipliers, validateScenario, analyticEAL } from './fair.js';

export const THREATS = Object.freeze(['ransomware', 'bec', 'data-breach', 'outage', 'device-loss']);
const COST_SEED_OFFSET = 0x9e3779b9; // separate stream so cost draws never shift loss draws
const MAX_COUPLED_LEF = 700; // exp(-lef) underflows beyond ~745

function checkEstimate(path, est, errors, { probability = false } = {}) {
  if (!est || typeof est !== 'object') return errors.push(`${path} is missing`);
  const { min, ml, max } = est;
  if (![min, ml, max].every(Number.isFinite)) return errors.push(`${path}: min, ml and max must be numbers`);
  if (min < 0) errors.push(`${path}: min cannot be negative`);
  if (!(min <= ml && ml <= max)) errors.push(`${path}: needs min <= ml <= max`);
  if (probability && max > 1) errors.push(`${path}: a reduction cannot exceed 1 (100%)`);
}

/** Throws a readable error if a control is malformed. Returns the control. */
export function validateControl(c) {
  const errors = [];
  if (!c || typeof c !== 'object') throw new Error('Control must be an object');
  if (!c.id || typeof c.id !== 'string') errors.push('id is required');
  if (!c.name) errors.push('name is required');
  const cost = c.cost ?? {};
  checkEstimate('cost.upfront', cost.upfront, errors);
  checkEstimate('cost.running', cost.running, errors);
  if (cost.perUserRunning) checkEstimate('cost.perUserRunning', cost.perUserRunning, errors);
  if (!(Number.isInteger(cost.amortiseYears?.value) && cost.amortiseYears.value >= 1)) {
    errors.push('cost.amortiseYears.value must be a whole number of years, at least 1');
  }
  if (!Array.isArray(c.effects) || c.effects.length === 0) errors.push('effects must be a non-empty list');
  (c.effects ?? []).forEach((e, i) => {
    const path = `effects[${i}]`;
    if (!TARGETS.includes(e?.target)) errors.push(`${path}: target must be one of ${TARGETS.join(', ')}`);
    if (!Array.isArray(e?.threats) || !e.threats.length || !e.threats.every((t) => THREATS.includes(t))) {
      errors.push(`${path}: threats must be a list from ${THREATS.join(', ')}`);
    }
    checkEstimate(`${path}.reduction`, e?.reduction, errors, { probability: true });
  });
  if (errors.length) {
    const err = new Error(`Invalid control "${c.id ?? '?'}":\n - ${errors.join('\n - ')}`);
    err.details = errors;
    throw err;
  }
  return c;
}

/** Effects of these controls that apply to this scenario's threat class. */
export function effectsFor(scenario, controls) {
  const out = [];
  for (const c of controls) {
    for (const e of c.effects) {
      if (!e.threats.includes(scenario.threatClass)) continue;
      if (e.target.startsWith('secondary') && !scenario.secondary) continue;
      out.push({ control: c.id, target: e.target, reduction: { ...e.reduction } });
    }
  }
  return out;
}

/** Does any effect of this control apply to the scenario? */
export function appliesTo(scenario, control) {
  return effectsFor(scenario, [control]).length > 0;
}

/**
 * Pure: returns a new scenario with the controls' effects added as `treatments`.
 * The input scenario and controls are not modified.
 */
export function applyControls(scenario, controls) {
  controls.forEach(validateControl);
  const treated = structuredClone(scenario);
  treated.treatments = [...(treated.treatments ?? []), ...effectsFor(scenario, controls)];
  treated.appliedControls = [...(treated.appliedControls ?? []), ...controls.map((c) => c.id)];
  return treated;
}

/** Mean annual cost of a set of controls for a business with `users` people. */
export function meanAnnualCost(controls, users) {
  let total = 0;
  for (const { cost } of controls) {
    total += meanOf(cost.upfront) / cost.amortiseYears.value + meanOf(cost.running);
    if (cost.perUserRunning) total += meanOf(cost.perUserRunning) * users;
  }
  return total;
}

/** Mean upfront (one-off) cost of a set of controls. */
export function meanUpfrontCost(controls) {
  return controls.reduce((t, c) => t + meanOf(c.cost.upfront), 0);
}

function drawAnnualCost(rng, controls, users) {
  let total = 0;
  for (const { cost } of controls) {
    total += sample(rng, cost.upfront) / cost.amortiseYears.value + sample(rng, cost.running);
    if (cost.perUserRunning) total += sample(rng, cost.perUserRunning) * users;
  }
  return total;
}

// Inverse-CDF Poisson: the same uniform u gives a count that can only fall as
// the rate falls. That keeps baseline and treated years paired (ADR 0003).
export function poissonInverse(lambda, u) {
  if (!(lambda >= 0) || lambda > MAX_COUPLED_LEF) {
    throw new Error(`loss events per year must be between 0 and ${MAX_COUPLED_LEF} for a control comparison`);
  }
  let k = 0;
  let p = Math.exp(-lambda);
  let cdf = p;
  const cap = lambda + 50 * Math.sqrt(lambda) + 50;
  while (u > cdf && k < cap) {
    k += 1;
    p *= lambda / k;
    cdf += p;
  }
  return k;
}

/**
 * Simulate the same years with and without controls (common random numbers).
 * Every draw is shared: frequency, the event count (through one uniform per
 * year), each event's losses and the secondary-loss coin flip. Only the
 * control multipliers differ, so the difference is the control, not noise.
 */
export function compare(scenario, controls, { iterations = 10000, seed = 20261130, users } = {}) {
  validateScenario(scenario);
  controls.forEach(validateControl);
  const nUsers = users ?? scenario.company?.staff ?? 1;
  const treatments = effectsFor(scenario, controls);
  const rng = createRng(seed);
  const costRng = createRng((seed ^ COST_SEED_OFFSET) >>> 0);
  const f = scenario.frequency;
  const sec = scenario.secondary;
  const baseline = new Float64Array(iterations);
  const treated = new Float64Array(iterations);
  const cost = new Float64Array(iterations);

  for (let i = 0; i < iterations; i++) {
    const lefBase = f.lef ? sample(rng, f.lef) : sample(rng, f.tef) * sample(rng, f.vulnerability);
    const m = drawMultipliers(rng, treatments);
    const lefTreated = lefBase * m['frequency.tef'] * m['frequency.vulnerability'];
    const u = rng.random();
    const nBase = poissonInverse(lefBase, u);
    const nTreated = poissonInverse(lefTreated, u); // <= nBase, since multipliers are <= 1
    let b = 0;
    let t = 0;
    for (let e = 0; e < nBase; e++) {
      const x = sample(rng, scenario.primaryLoss);
      let y = 0;
      let hitBase = false;
      let hitTreated = false;
      if (sec) {
        const chance = sample(rng, sec.probability);
        const coin = rng.random();
        hitBase = coin < chance;
        hitTreated = coin < chance * m['secondary.probability'];
        if (hitBase) y = sample(rng, sec.loss);
      }
      b += x + (hitBase ? y : 0);
      if (e < nTreated) t += x * m.primaryLoss + (hitTreated ? y * m['secondary.loss'] : 0);
    }
    baseline[i] = b;
    treated[i] = t;
    cost[i] = drawAnnualCost(costRng, controls, nUsers);
  }

  const treatedScenario = applyControls(scenario, controls);
  return {
    scenarioId: scenario.id, controls: controls.map((c) => c.id), iterations, seed, users: nUsers,
    baseline, treated, cost,
    analytic: { baselineEAL: analyticEAL(scenario), treatedEAL: analyticEAL(treatedScenario),
      annualCost: meanAnnualCost(controls, nUsers), upfrontCost: meanUpfrontCost(controls),
      amortisedUpfront: controls.reduce((s, c) => s + meanOf(c.cost.upfront) / c.cost.amortiseYears.value, 0) },
  };
}
