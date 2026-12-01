// Loss exceedance chart as plain SVG (no library, no inline styles, so it works under a strict CSP).
import { exceedanceCurve, logTicks, rmShort, pct } from './model.js';

const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs = {}, text) => {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
};

/**
 * series: [{ label, sorted (ascending Float64Array), cls }]
 * Returns an <svg> showing, for each loss amount, the chance a year's loss exceeds it.
 */
export function lossExceedanceChart(series, { title = 'Loss exceedance curve' } = {}) {
  const W = 720; const H = 340;
  const m = { l: 64, r: 16, t: 16, b: 48 };
  // x axis: from a round number below the smallest typical loss to the 1-in-1,000 year of the first series.
  const ref = series[0].sorted;
  const positives = ref.filter((v) => v > 0);
  const p1 = positives[Math.floor(positives.length * 0.01)] ?? 100;
  const lo = 10 ** Math.floor(Math.log10(Math.max(100, p1)));
  const hi = Math.max(lo * 10, ref[Math.floor(ref.length * 0.999)] || lo * 10);
  const yMax = Math.min(1, Math.max(0.05, ...series.map((s) => s.sorted.filter((v) => v > 0).length / s.sorted.length)) * 1.1);
  const x = (v) => m.l + (Math.log10(v / lo) / Math.log10(hi / lo)) * (W - m.l - m.r);
  const y = (p) => H - m.b - (p / yMax) * (H - m.t - m.b);

  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': title, class: 'lec' });
  svg.append(el('title', {}, title));

  const grid = el('g', { class: 'lec-grid' });
  for (const t of logTicks(lo, hi)) {
    grid.append(el('line', { x1: x(t), x2: x(t), y1: m.t, y2: H - m.b }));
    grid.append(el('text', { x: x(t), y: H - m.b + 18, 'text-anchor': 'middle' }, rmShort(t)));
  }
  const steps = 4;
  for (let i = 0; i <= steps; i++) {
    const p = (yMax * i) / steps;
    grid.append(el('line', { x1: m.l, x2: W - m.r, y1: y(p), y2: y(p) }));
    grid.append(el('text', { x: m.l - 8, y: y(p) + 4, 'text-anchor': 'end' }, pct(p, yMax < 0.2 ? 1 : 0)));
  }
  grid.append(el('text', { x: (W + m.l) / 2, y: H - 8, 'text-anchor': 'middle', class: 'lec-axis' }, 'Loss in a year (log scale)'));
  grid.append(el('text', { x: 14, y: (H - m.b) / 2, transform: `rotate(-90 14 ${(H - m.b) / 2})`, 'text-anchor': 'middle', class: 'lec-axis' }, 'Chance of exceeding'));
  svg.append(grid);

  for (const s of series) {
    const pts = exceedanceCurve(s.sorted, { from: lo, to: hi, points: 80 });
    const d = pts.map((pt, i) => `${i ? 'L' : 'M'}${x(pt.x).toFixed(1)},${y(pt.p).toFixed(1)}`).join('');
    svg.append(el('path', { d, class: `lec-line ${s.cls}` }));
  }
  return svg;
}
