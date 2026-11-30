// Return on security investment from a paired comparison (see controls.js compare()).
//
//   Risk reduction (dEAL) = expected annual loss before - after
//   ROSI                  = (dEAL - annual cost) / annual cost
//   Payback (years)       = upfront cost / (dEAL - yearly running cost)
//   Pays for itself       = share of simulated years where that year's avoided
//                           loss is at least that year's control cost

import { mean, sorted, percentileSorted } from './stats.js';

/** ROSI on plain numbers. Returns NaN when the cost is zero or negative. */
export function rosi(riskReduction, annualCost) {
  return annualCost > 0 ? (riskReduction - annualCost) / annualCost : NaN;
}

/** Years to earn back the upfront cost. Infinity if the control never pays back. */
export function paybackYears(upfront, riskReduction, runningCost) {
  const net = riskReduction - runningCost;
  if (net <= 0) return Infinity;
  return upfront / net;
}

const pctl = (values, ps) => {
  const s = sorted(values);
  return Object.fromEntries(ps.map((p) => [`p${p}`, percentileSorted(s, p)]));
};

/** Summarise a compare() result into the ROI metrics. */
export function roiSummary(cmp) {
  const n = cmp.iterations;
  const benefit = new Float64Array(n);
  const net = new Float64Array(n);
  let pays = 0;
  for (let i = 0; i < n; i++) {
    benefit[i] = cmp.baseline[i] - cmp.treated[i];
    net[i] = benefit[i] - cmp.cost[i];
    if (benefit[i] >= cmp.cost[i]) pays += 1;
  }
  const before = pctl(cmp.baseline, [95]);
  const after = pctl(cmp.treated, [95]);
  const ealBefore = mean(cmp.baseline);
  const ealAfter = mean(cmp.treated);
  const annualCost = mean(cmp.cost);
  const riskReduction = ealBefore - ealAfter;
  const upfront = cmp.analytic.upfrontCost;
  // Yearly running cost = total annual cost minus the amortised share of the upfront cost.
  const running = Math.max(0, annualCost - cmp.analytic.amortisedUpfront);
  return {
    scenarioId: cmp.scenarioId,
    controls: cmp.controls,
    iterations: n,
    seed: cmp.seed,
    ealBefore,
    ealAfter,
    riskReduction,
    p95Before: before.p95,
    p95After: after.p95,
    p95Reduction: before.p95 - after.p95,
    annualCost,
    upfrontCost: upfront,
    rosi: rosi(riskReduction, annualCost),
    runningCost: running,
    paybackYears: paybackYears(upfront, riskReduction, running),
    chancePaysForItself: pays / n,
    benefit: pctl(benefit, [10, 50, 90]),
    netBenefit: pctl(net, [10, 50, 90]),
    analytic: cmp.analytic,
  };
}
