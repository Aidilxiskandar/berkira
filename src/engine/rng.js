// Seeded pseudo-random number generation.
// A fixed seed makes every simulation reproducible, which matters for
// audit: the same inputs + seed always give the same report.

/** mulberry32: small, fast 32-bit PRNG. Returns a function giving floats in [0, 1). */
export function createRng(seed = 1) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let spare = null;
  return {
    /** Uniform in [0, 1). */
    random: next,
    /** Uniform in (0, 1): never exactly 0, safe for Math.log. */
    open() {
      let u = next();
      while (u === 0) u = next();
      return u;
    },
    /** Standard normal via the Box-Muller transform (caches the second value). */
    normal() {
      if (spare !== null) {
        const s = spare;
        spare = null;
        return s;
      }
      const u1 = this.open();
      const u2 = next();
      const r = Math.sqrt(-2 * Math.log(u1));
      spare = r * Math.sin(2 * Math.PI * u2);
      return r * Math.cos(2 * Math.PI * u2);
    },
  };
}
