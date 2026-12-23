// Light and colour as a function of scale. Keys are blended, so the mood shifts without a cut.
import { stage } from './shots.js';
import { SUN_DIR, norm } from './astro.js';

const cool = norm(stage(-0.55, 0.65, 0.5)), side = norm(stage(-0.8, 0.45, 0.4)), sun = SUN_DIR;
const K = {
  key: side, keyCol: [3, 3, 3], up: [0.2, 0.22, 0.28], dn: [0.05, 0.05, 0.07], exposure: 1, bloom: 0.08, contrast: 1.38, sat: 1.28,
  dof: 0, vignette: 0.4, tint: [1, 1, 1], bgA: [0.01, 0.01, 0.02], bgB: [0.002, 0.002, 0.005], bgTex: 0, space: 0, sky: 0, rings: 0, accent: [233, 217, 180], scrim: 0.45, lift: 0,
};
const key = (L, o) => [L, { ...K, ...o }];
const quantum = { key: cool, bgA: [0.011, 0.007, 0.034], bgB: [0.0015, 0.0015, 0.007], bgTex: 1, keyCol: [2.6, 2.7, 3.4], up: [0.22, 0.2, 0.42], dn: [0.08, 0.04, 0.16], accent: [190, 180, 255], bloom: 0.14, rings: 0.35, dof: 0 };
const molecule = { key: cool, bgA: [0.010, 0.045, 0.055], bgB: [0.002, 0.007, 0.012], bgTex: 1, keyCol: [3.5, 3.4, 3.1], up: [0.24, 0.42, 0.48], dn: [0.06, 0.09, 0.13], accent: [150, 226, 215], bloom: 0.07, rings: 0.12, dof: 0.03 };
const life = { key: norm(stage(-0.8, 0.5, 0.28)), bgA: [0.13, 0.055, 0.03], bgB: [0.022, 0.007, 0.008], bgTex: 1, keyCol: [1.75, 1.5, 1.22], up: [0.11, 0.085, 0.085], dn: [0.05, 0.02, 0.02], vignette: 0.62, accent: [255, 200, 150], bloom: 0.07, rings: 0.08, dof: 0.035 };
const giza = { key: sun, sky: 1, keyCol: [4.6, 3.75, 2.75], up: [0.42, 0.52, 0.72], dn: [0.36, 0.27, 0.18], accent: [255, 214, 150], bloom: 0.05, rings: 0.05, dof: 0.012, vignette: 0.3, scrim: 0.6 };
const space = { key: sun, space: 1, sky: 1, keyCol: [5, 4.85, 4.6], up: [0.012, 0.014, 0.02], dn: [0.006, 0.007, 0.01], accent: [176, 205, 255], bloom: 0.07, rings: 0.12, scrim: 0.35 };
const deep = { ...space, sky: 0, accent: [205, 190, 255], bloom: 0.1, rings: 0.1 };

export const MOODS = [
  key(-17.6, { ...quantum, rings: 0.3 }), key(-13.6, { ...quantum, rings: 0.4 }), key(-12.4, { ...quantum, rings: 1 }), key(-10.2, { ...quantum, rings: 1 }), key(-9.3, { ...quantum, rings: 0.25 }),
  key(-8.6, molecule), key(-6.3, molecule), key(-5.6, { ...life, bgA: [0.06, 0.04, 0.03] }), key(-4.2, life),
  key(-3.75, { ...giza, sky: 1, dof: 0.06 }), key(-1.0, { ...giza, dof: 0.05 }), key(-0.3, { ...giza, dof: 0.032 }), key(0.65, { ...giza, dof: 0.011 }),
  key(1.6, { ...giza, dof: 0.003 }), key(2.4, { ...giza, dof: 0 }), key(4.6, { ...giza, dof: 0, space: 0.2 }), key(5.6, { ...space, up: [0.1, 0.12, 0.16], dn: [0.05, 0.045, 0.04] }), key(6.4, { ...space, up: [0.03, 0.036, 0.05] }), key(7.2, space),
  key(10, space), key(13.2, { ...space, rings: 0.2 }), key(14.8, { ...space, rings: 0.9 }), key(16.2, { ...space, rings: 0.8 }), key(16.9, { ...deep, rings: 0.1 }), key(21.6, deep), key(22.3, { ...deep, rings: 0.5 }), key(23.1, deep), key(27.4, deep),
];
const mix = (a, b, u) => Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * u) : a + (b - a) * u;
export function mood(L) {
  let i = 0; while (i < MOODS.length - 2 && L > MOODS[i + 1][0]) i++;
  const [a, A] = MOODS[i], [b, B] = MOODS[i + 1]; let u = Math.min(1, Math.max(0, (L - a) / (b - a))); u = u * u * (3 - 2 * u);
  const m = {}; for (const k in A) m[k] = mix(A[k], B[k], u);
  m.key = norm(m.key); m.accent = `rgb(${m.accent.map(Math.round).join(' ')})`;
  return m;
}
