// FAIR-style risk simulation.
//
// The model (described in our own words; see docs/methodology.md):
//
//   Annual loss = sum over each loss event in the year of
//                 primary loss + (sometimes) secondary loss
//
//   Number of loss events ~ Poisson(LEF)
//   LEF (loss events per year) = TEF x Vulnerability, or given directly
//     TEF           = how often a threat actor tries per year
//     Vulnerability = chance an attempt turns into a loss (0..1)
//   Primary loss    = direct cost to the business (downtime, recovery, staff time)
//   Secondary loss  = cost from outsiders reacting (regulator fines, customers
//                     leaving, legal), which only happens in some events
//
// One iteration = one simulated year. Thousands of iterations give a
// distribution of annual losses, not a single guess.

import { createRng } from './rng.js';
import { sample, samplePoisson, meanOf } from './distributions.js';

export const DEFAULTS = Object.freeze({ iterations: 10000, seed: 20261130 });
const MAX_ITERATIONS = 1_000_000;
const MAX_LEF = 10_000;

/** Parts of a scenario a control can reduce (see src/engine/controls.js). */
export const TARGETS = Object.freeze([
  'frequency.tef', 'frequency.vulnerability', 'primaryLoss', 'secondary.probability', 'secondary.loss',
]);

/** Throws a readable error if a scenario is malformed. Returns the scenario. */
export function validateScenario(s) {
  const errors = [];
  const checkRange = (path, est, { probability = false } = {}) => {
    if (!est || typeof est !== 'object') {
      errors.push(`${path} is missing`);
      return;
    }
    if (est.dist === 'lognormal') {
      const { p05, p95 } = est;
      if (!(Number.isFinite(p05) && Number.isFinite(p95) && p05 > 0 && p95 > p05)) {
        errors.push(`${path}: lognormal needs 0 < p05 < p95`);
      }
      if (probability) errors.push(`${path}: probabilities must use min/ml/max, not lognormal`);
      return;
    }
    const { min, ml, max } = est;
    if (![min, ml, max].every(Number.isFinite)) {
      errors.push(`${path}: min, ml and max must all be numbers`);
      return;
    }
    if (min < 0) errors.push(`${path}: min cannot be negative`);
    if (!(min <= ml && ml <= max)) errors.push(`${path}: needs min <= ml <= max`);
    if (probability && max > 1) errors.push(`${path}: probability cannot exceed 1`);
  };

  if (!s || typeof s !== 'object') throw new Error('Scenario must be an object');
  if (!s.id || typeof s.id !== 'string') errors.push('id is required');

  const f = s.frequency || {};
  if (f.lef) {
    checkRange('frequency.lef', f.lef);
    if (f.tef || f.vulnerability) errors.push('frequency: give either lef, or tef + vulnerability, not both');
  } else {
    checkRange('frequency.tef', f.tef);
    checkRange('frequency.vulnerability', f.vulnerability, { probability: true });
  }
  checkRange('primaryLoss', s.primaryLoss);
  if (s.secondary) {
    checkRange('secondary.probability', s.secondary.probability, { probability: true });
    checkRange('secondary.loss', s.secondary.loss);
  }

  if (s.treatments !== undefined) {
    if (!Array.isArray(s.treatments)) errors.push('treatments must be a list');
    else s.treatments.forEach((tr, i) => {
      const path = `treatments[${i}]`;
      if (!TARGETS.includes(tr?.target)) errors.push(`${path}: target must be one of ${TARGETS.join(', ')}`);
      if (tr?.target?.startsWith('secondary') && !s.secondary) errors.push(`${path}: scenario has no secondary loss`);
      checkRange(`${path}.reduction`, tr?.reduction, { probability: true });
    });
  }

  const lefMax = f.lef
    ? (f.lef.max ?? f.lef.p95 * 10)
    : (f.tef?.max ?? f.tef?.p95 * 10) * (f.vulnerability?.max ?? 1);
  if (Number.isFinite(lefMax) && lefMax > MAX_LEF) {
    errors.push(`frequency: more than ${MAX_LEF} loss events a year is outside this model's range`);
  }

  if (errors.length) {
    const err = new Error(`Invalid scenario "${s.id ?? '?'}":\n - ${errors.join('\n - ')}`);
    err.details = errors;
    throw err;
  }
  return s;
}

/** Expected annual loss computed directly from the input means (no simulation). */
export function analyticEAL(s) {
  const f = s.frequency;
  const m = meanMultipliers(s);
  const lef = (f.lef ? meanOf(f.lef) : meanOf(f.tef) * meanOf(f.vulnerability)) * m['frequency.tef'] * m['frequency.vulnerability'];
  let perEvent = meanOf(s.primaryLoss) * m.primaryLoss;
  if (s.secondary) {
    perEvent += meanOf(s.secondary.probability) * m['secondary.probability'] * meanOf(s.secondary.loss) * m['secondary.loss'];
  }
  return lef * perEvent;
}

// Expected (1 - reduction) per target. Reductions are independent draws, so means multiply.
function meanMultipliers(s) {
  const m = Object.fromEntries(TARGETS.map((k) => [k, 1]));
  for (const tr of s.treatments ?? []) m[tr.target] *= 1 - meanOf(tr.reduction);
  return m;
}

/**
 * Draw this year's control effects. Returns multipliers (1 - reduction) per target.
 * Exported so compare() in controls.js uses exactly the same rule.
 */
export function drawMultipliers(rng, treatments) {
  const m = { 'frequency.tef': 1, 'frequency.vulnerability': 1, primaryLoss: 1, 'secondary.probability': 1, 'secondary.loss': 1 };
  for (const tr of treatments) m[tr.target] *= 1 - sample(rng, tr.reduction);
  return m;
}

/**
 * Run the Monte Carlo simulation.
 * Returns typed arrays (one entry per simulated year) so callers can compute
 * any statistic they need.
 */
export function simulate(scenario, opts = {}) {
  validateScenario(scenario);
  const iterations = opts.iterations ?? DEFAULTS.iterations;
  const seed = opts.seed ?? DEFAULTS.seed;
  if (!Number.isInteger(iterations) || iterations < 1 || iterations > MAX_ITERATIONS) {
    throw new Error(`iterations must be an integer from 1 to ${MAX_ITERATIONS}`);
  }

  const rng = createRng(seed);
  const f = scenario.frequency;
  const annualLoss = new Float64Array(iterations);
  const events = new Uint32Array(iterations);
  const primary = new Float64Array(iterations);
  const secondary = new Float64Array(iterations);

  const treatments = scenario.treatments ?? [];
  const none = drawMultipliers(rng, []); // all 1, draws nothing

  for (let i = 0; i < iterations; i++) {
    let lef = f.lef ? sample(rng, f.lef) : sample(rng, f.tef) * sample(rng, f.vulnerability);
    // Control effectiveness is drawn once per simulated year (ADR 0003).
    // With no treatments nothing extra is drawn, so untreated results are unchanged.
    const m = treatments.length ? drawMultipliers(rng, treatments) : none;
    lef *= m['frequency.tef'] * m['frequency.vulnerability'];
    const n = samplePoisson(rng, lef);
    let p = 0;
    let q = 0;
    for (let e = 0; e < n; e++) {
      p += sample(rng, scenario.primaryLoss) * m.primaryLoss;
      if (scenario.secondary) {
        const chance = sample(rng, scenario.secondary.probability) * m['secondary.probability'];
        if (rng.random() < chance) q += sample(rng, scenario.secondary.loss) * m['secondary.loss'];
      }
    }
    events[i] = n;
    primary[i] = p;
    secondary[i] = q;
    annualLoss[i] = p + q;
  }

  return { scenarioId: scenario.id, iterations, seed, annualLoss, events, primary, secondary };
}
