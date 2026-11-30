// Summary statistics over simulated annual losses.

export function mean(values) {
  let sum = 0;
  for (const v of values) sum += v;
  return values.length ? sum / values.length : 0;
}

/** Returns a sorted copy (does not touch the input). */
export function sorted(values) {
  return Float64Array.from(values).sort();
}

/** Percentile (0..100) with linear interpolation, on an already-sorted array. */
export function percentileSorted(sortedValues, p) {
  const n = sortedValues.length;
  if (n === 0) return NaN;
  if (p <= 0) return sortedValues[0];
  if (p >= 100) return sortedValues[n - 1];
  const idx = (p / 100) * (n - 1);
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sortedValues[lo] + (sortedValues[hi] - sortedValues[lo]) * (idx - lo);
}

/** Share of simulated years where loss is strictly greater than the threshold. */
export function probabilityExceeding(values, threshold) {
  let count = 0;
  for (const v of values) if (v > threshold) count += 1;
  return values.length ? count / values.length : 0;
}

/**
 * Loss exceedance curve: for each loss amount, the chance that a year's loss
 * is bigger than it. This is the main chart a board reads.
 * Points are log-spaced between the smallest non-zero and largest loss.
 */
export function lossExceedanceCurve(values, points = 40) {
  const s = sorted(values);
  const n = s.length;
  const positive = s.filter((v) => v > 0);
  if (positive.length === 0) return [{ loss: 0, probability: 0 }];
  const lo = Math.log10(positive[0]);
  const hi = Math.log10(positive[positive.length - 1]);
  const curve = [];
  for (let i = 0; i < points; i++) {
    const loss = 10 ** (lo + ((hi - lo) * i) / Math.max(points - 1, 1));
    // binary search: first index with value > loss
    let a = 0;
    let b = n;
    while (a < b) {
      const m = (a + b) >> 1;
      if (s[m] > loss) b = m;
      else a = m + 1;
    }
    curve.push({ loss, probability: (n - a) / n });
  }
  return curve;
}

/** Standard summary used by reports and the cross-check. */
export function summarize(result) {
  const s = sorted(result.annualLoss);
  const pct = (p) => percentileSorted(s, p);
  const zeroYears = probabilityExceeding(result.annualLoss, 0);
  return {
    scenarioId: result.scenarioId,
    iterations: result.iterations,
    seed: result.seed,
    meanAnnualLoss: mean(result.annualLoss),
    meanEvents: mean(result.events),
    meanPrimary: mean(result.primary),
    meanSecondary: mean(result.secondary),
    probabilityOfAnyLoss: zeroYears,
    p10: pct(10),
    p50: pct(50),
    p90: pct(90),
    p95: pct(95),
    p99: pct(99),
    max: s[s.length - 1],
  };
}
