// Numbers to words. Every figure on screen that depends on size is computed here from SI values.
import { AU, LY } from './astro.js';

/** Superscript as HTML: the bundled fonts lack the Unicode superscript digits. */
export const sup = s => `<sup>${String(s).replace('-', '−')}</sup>`;

export const UNITS = {
  am: 1e-18, fm: 1e-15, pm: 1e-12, nm: 1e-9, 'µm': 1e-6, mm: 1e-3, cm: 1e-2, m: 1, km: 1e3,
  'million km': 1e9, 'billion km': 1e12, AU, 'light-years': LY, 'thousand light-years': 1e3 * LY,
  'million light-years': 1e6 * LY, 'billion light-years': 1e9 * LY,
};

/** 3 significant figures, thousands separated, no trailing zeros. */
export function num(x, sig = 3) {
  if (x === 0) return '0';
  const e = Math.floor(Math.log10(Math.abs(x)));
  const r = Number(x.toPrecision(Math.max(sig, 1)));
  return r.toLocaleString('en-GB', { maximumFractionDigits: Math.max(0, sig - 1 - e) });
}
export function sci(x, sig = 3) {
  const [m, e] = x.toExponential(sig - 1).split('e');
  return `${Number(m)} × 10${sup(Number(e))}`;
}
export const inUnit = (m, unit, sig = 3) => { const n = num(m / UNITS[unit], sig); return `${n} ${n === '1' && unit === 'light-years' ? 'light-year' : unit}`; };

/** Reads well at any scale: used by the live view-width counter and the scale bar. */
const LADDER = [['am', 1e3], ['fm', 1e3], ['pm', 1e3], ['nm', 1e3], ['µm', 1e3], ['mm', 10], ['cm', 100], ['m', 1e3], ['km', 1e6], ['million km', 1e3], ['billion km', 15],
  ['AU', 2e4], ['light-years', 1e4], ['thousand light-years', 1e3], ['million light-years', 1e3], ['billion light-years', Infinity]];
export function natural(m, sig = 3) {
  for (const [u, max] of LADDER) if (m / UNITS[u] < max * 0.99995) return inUnit(m, u, sig);
}
export const MSUN = 1.98841e30;
export function mass(kg) {
  if (kg > 1e51) return `${sci(kg, 2)} kg`;
  const suns = kg / MSUN;
  if (suns >= 1e15) return `${sci(suns, 2)} Suns`;
  for (const [n, w] of [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']]) if (suns >= n) return `${num(suns / n)} ${w} Suns`;
  if (suns >= 0.05 && num(suns) !== '1') return `${num(suns)} Suns`;
  if (kg >= 1e6) return `${sci(kg, 2)} kg`;
  if (kg >= 5e3) return `${num(kg / 1e3)} tonnes`;
  if (kg >= 1) return `${num(kg)} kg`;
  if (kg >= 1e-3) return `${num(kg * 1e3)} g`;
  if (kg >= 1e-6) return `${num(kg * 1e6)} mg`;
  return `${sci(kg, 2)} kg`;
}
/** A 1-2-5 length that fits within `max` metres. */
export function niceBar(max) {
  const p = 10 ** Math.floor(Math.log10(max)), m = max / p;
  return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * p;
}
