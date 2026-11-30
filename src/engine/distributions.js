// Probability distributions used to express uncertain estimates.
//
// Analysts rarely know an exact number ("ransomware will cost RM212,000").
// They can usually give a range: lowest plausible, most likely, highest
// plausible. These functions turn such ranges into random draws.

const Z95 = 1.6448536269514722; // standard normal quantile at 0.95

/** Gamma(shape, 1) via Marsaglia & Tsang (2000). */
export function sampleGamma(rng, shape) {
  if (shape < 1) {
    // Boost trick: Gamma(k) = Gamma(k+1) * U^(1/k)
    return sampleGamma(rng, shape + 1) * Math.pow(rng.open(), 1 / shape);
  }
  const d = shape - 1 / 3;
  const c = 1 / Math.sqrt(9 * d);
  for (;;) {
    let x;
    let v;
    do {
      x = rng.normal();
      v = 1 + c * x;
    } while (v <= 0);
    v = v * v * v;
    const u = rng.open();
    if (u < 1 - 0.0331 * x ** 4) return d * v;
    if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v;
  }
}

/** Beta(a, b) from two gamma draws. */
export function sampleBeta(rng, a, b) {
  const x = sampleGamma(rng, a);
  const y = sampleGamma(rng, b);
  return x / (x + y);
}

/**
 * PERT parameters for a min / most-likely / max estimate.
 * Standard PERT uses lambda = 4, which weights the most-likely value.
 */
export function pertParams({ min, ml, max }, lambda = 4) {
  const range = max - min;
  return {
    alpha: 1 + (lambda * (ml - min)) / range,
    beta: 1 + (lambda * (max - ml)) / range,
    mean: (min + lambda * ml + max) / (lambda + 2),
  };
}

export function samplePert(rng, est) {
  const { min, max } = est;
  if (max === min) return min;
  const { alpha, beta } = pertParams(est);
  return min + sampleBeta(rng, alpha, beta) * (max - min);
}

/**
 * Lognormal from a 90% confidence interval (p05, p95).
 * Good for losses with a long right tail (a few events cost far more than usual).
 */
export function lognormalParams({ p05, p95 }) {
  const mu = (Math.log(p05) + Math.log(p95)) / 2;
  const sigma = (Math.log(p95) - Math.log(p05)) / (2 * Z95);
  return { mu, sigma, mean: Math.exp(mu + (sigma * sigma) / 2) };
}

export function sampleLognormal(rng, est) {
  const { mu, sigma } = lognormalParams(est);
  return Math.exp(mu + sigma * rng.normal());
}

/**
 * Poisson(lambda): number of loss events in a simulated year.
 * Knuth's method is exact but slow for big lambda, so large rates are split
 * into chunks (a sum of independent Poissons is Poisson).
 */
export function samplePoisson(rng, lambda) {
  if (lambda <= 0) return 0;
  const CHUNK = 30;
  let total = 0;
  let remaining = lambda;
  while (remaining > 0) {
    const l = Math.min(remaining, CHUNK);
    remaining -= l;
    const limit = Math.exp(-l);
    let k = 0;
    let p = rng.random();
    while (p > limit) {
      k += 1;
      p *= rng.random();
    }
    total += k;
  }
  return total;
}

/**
 * Draw from an estimate object. Two shapes are accepted:
 *   { min, ml, max }                       -> PERT (the default)
 *   { dist: "lognormal", p05, p95 }        -> lognormal
 */
export function sample(rng, est) {
  if (est.dist === 'lognormal') return sampleLognormal(rng, est);
  return samplePert(rng, est);
}

/** Analytic mean of an estimate, used for sanity checks and quick previews. */
export function meanOf(est) {
  if (est.dist === 'lognormal') return lognormalParams(est).mean;
  if (est.max === est.min) return est.min;
  return pertParams(est).mean;
}
