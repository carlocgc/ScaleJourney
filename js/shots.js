// Direction. One entry per object: how large it is in frame, where it sits, how long we look.
//   frac    object size / view width at its stop (this only sets WHEN we stop; size is never cheated)
//   s       where the subject's centre sits in the frame [x, y, depth], in view widths
//   o       where the spine (our quark, Giza, the Earth...) sits meanwhile, for visitors
//   pos     fixed world position in metres; without it a visitor is placed from s and o
//   truePos where a visitor really is; it travels there after its stop
//   (positions of the space visitors come from a solver that keeps them from touching or hiding one another; tools/overlap.mjs checks it)
import { orient, basis } from './engine.js';
import * as A from './astro.js';

const { look, ecliptic, galactic } = orient;
const { add, mul, LY, AU, R_EARTH } = A;

// Giza stage: right, up and back as seen by a camera looking north-west.
export const DEPTH = 45e-6;                            // our cell lies this far under the skin
export const GROUND_Y = -1.1536 + DEPTH, STONE_Y = -0.0592 + DEPTH; // the hand rests on a block of limestone
const h = Math.SQRT1_2;
export const stage = (right, up, back) => [h * right + h * back, up, -h * right + h * back];
export const at = yaw => (right, up, back) => { const c = Math.cos(yaw * Math.PI / 180), s = Math.sin(yaw * Math.PI / 180); return [c * right + s * back, up, -s * right + c * back]; };
const onGround = (right, height, back) => stage(right, GROUND_Y + height / 2, back);

const fm = 1e-15, pm = 1e-12, nm = 1e-9, um = 1e-6, mm = 1e-3, km = 1e3;
const NUCLEUS = [1.5 * fm, -0.7 * fm, -0.6 * fm];
// The Sun stands beside us 21 degrees higher in the frame than its light really comes from, to clear the text
const sunDir = (() => { const [r, u, b] = basis(ecliptic(156, -24)), d = A.SUN_DIR, x = A.dot(d, r), y = A.dot(d, u), a = (x < 0 ? -1 : 1) * 21 * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return add(add(mul(r, x * c - y * s), mul(u, x * s + y * c)), mul(b, A.dot(d, b))); })();
const moonDir = A.sub(A.MOON_POS, A.EARTH_CENTRE);
const GC = add(A.SUN_POS, mul(A.galactic(0, 0), 26996 * LY));
const M31 = A.skyPos(10.6847, 41.269, 2.48e6 * LY);

export const SHOTS = {
  // ---- quantum
  quark: { frac: 0.36, pos: [0, 0, 0], s: [0.1, 0.02, 0], dwell: 4.8 },
  proton: { frac: 0.42, pos: [0.33 * fm, -0.2 * fm, -0.12 * fm], s: [0.12, 0, 0], dwell: 4.03 },
  c12nucleus: { frac: 0.33, pos: NUCLEUS, s: [0.12, 0, 0], dwell: 3.46 },
  goldnucleus: { frac: 0.3, s: [0.2, 0.02, 0], o: [-0.13, -0.02, 0], dwell: 3.26 },
  hatom: { frac: 0.34, s: [0.2, 0.02, 0], o: [-0.2, 0.02, 0], dwell: 3.26 },
  water: { frac: 0.38, s: [0.2, 0.02, 0], o: [-0.26, 0.02, 0], dwell: 3.07 },
  carbon: { frac: 0.42, pos: NUCLEUS, s: [0.1, 0, 0], dwell: 4.8 },
  c60: { frac: 0.36, s: [0.19, 0.02, 0], o: [-0.2, -0.02, 0], dwell: 3.07 },
  dna: { frac: 0.3, pos: [-0.671 * nm, 0.141 * nm, -0.438 * nm], s: [0.08, 0, 0], dwell: 3.65 },
  haemoglobin: { frac: 0.38, s: [0.2, 0.02, 0], o: [-0.2, 0, 0], dwell: 3.07 },
  nucleosome: { frac: 0.36, pos: [-0.221 * nm, 11.698 * nm, -0.498 * nm], s: [0.08, 0, 0], dwell: 3.46 },
  ribosome: { frac: 0.4, s: [0.2, 0.01, 0], o: [-0.2, -0.05, 0], dwell: 3.07 },
  sarscov2: { frac: 0.38, s: [0.19, 0.01, 0], o: [-0.2, -0.05, 0], dwell: 3.26 },
  t4phage: { frac: 0.42, s: [0.18, 0.0, 0], o: [-0.2, -0.05, 0], dwell: 3.07 },
  greenlight: { frac: 0.4, s: [0.12, 0.02, 0], o: [-0.2, -0.1, -0.02], dwell: 3.46 },
  // ---- life
  ecoli: { frac: 0.42, s: [0.16, 0.03, 0], o: [-0.2, -0.05, -0.22], dwell: 3.07 },
  rbc: { frac: 0.36, s: [0.2, 0.05, 0], o: [-0.2, -0.05, -0.22], dwell: 2.88 },
  cellnucleus: { frac: 0.34, pos: stage(-3.3 * um, 0.6 * um, -0.25 * um), s: [0.02, 0, 0], dwell: 2.88 },
  skincell: { frac: 0.4, pos: stage(-4 * um, -1 * um, -0.25 * um), s: [0.08, 0, 0], dwell: 3.26 },
  hair: { frac: 0.4, pos: stage(-6 * um, 84 * um, -130 * um), s: [0.06, 0.07, 0], dwell: 2.88 },
  egg: { frac: 0.3, pos: stage(160 * um, 128 * um, -40 * um), s: [0.19, 0.04, 0], dwell: 2.88 },
  tardigrade: { frac: 0.42, pos: stage(0.56 * mm, 0.21 * mm, -0.2 * mm), s: [0.14, 0.05, 0], dwell: 3.26 },
  ant: { frac: 0.42, pos: stage(2.9 * mm, 0.88 * mm, -1.1 * mm), s: [0.14, 0.03, 0], dwell: 2.88 },
  honeybee: { frac: 0.42, pos: stage(13.4 * mm, 2.9 * mm, -3.6 * mm), s: [0.14, 0.05, 0], dwell: 2.88 },
  golfball: { frac: 0.34, pos: stage(54 * mm, STONE_Y + 21.3 * mm, -96 * mm), s: [0.16, 0.09, 0], dwell: 2.69 },
  hand: { frac: 0.42, pos: stage(3 * mm, -25 * mm, 0), s: [0.1, 0.02, 0], dwell: 2.88 },
  // ---- Giza
  person: { frac: 0.38, pos: [0.361, GROUND_Y + 0.85, -0.314], s: [0.1, -0.02, 0], dwell: 5.28 },
  elephant: { frac: 0.28, pos: at(80)(6.6, GROUND_Y + 1.75, -2.6), s: [0.13, -0.03, 0], dwell: 2.69 },
  bluewhale: { frac: 0.52, pos: at(71)(24, 7.5, -14), s: [0.12, 0.05, 0], dwell: 2.88 },
  saturnv: { frac: 0.42, pos: at(54)(76, GROUND_Y + 55.32, -26), s: [0.17, 0.005, 0], dwell: 2.88 },
  pyramid: { frac: 0.37, pos: [-242, GROUND_Y + 69.25, 0], s: [0.08, 0, 0], dwell: 3.84 },
  eiffel: { frac: 0.45, pos: onGround(130, 330, -260), s: [0.2, 0.005, 0], dwell: 2.69 },
  burj: { frac: 0.46, pos: onGround(420, 828, -420), s: [0.19, 0.005, 0], dwell: 2.69 },
  comet67p: { frac: 0.4, pos: stage(3300, 3100, -1200), s: [0.15, 0.05, 0], dwell: 2.88 },
  everest: { frac: 0.36, pos: onGround(11500, 8848.86, -8000), s: [0.15, 0.02, 0], dwell: 2.88 },
  neutronstar: { frac: 0.36, pos: stage(27000, 19000, -6000), s: [0.17, 0.05, 0], dwell: 3.26 },
  niledelta: { frac: 0.42, pos: [6e3, -1e3, -1.15e5], s: [0.1, 0.01, 0], dwell: 3.26 },
  // ---- worlds
  ceres: { frac: 0.4, pos: [1.0e6, 0.66e6, -0.35e6], s: [0.17, 0.05, 0], dwell: 2.69 },
  moon: { frac: 0.42, pos: [3.5e6, 2.3e6, -1.2e6], s: [0.17, 0.05, 0], dwell: 2.88, truePos: A.MOON_POS, trueL: [6.95, 8.95] },
  earth: { frac: 0.43, pos: A.EARTH_CENTRE, s: [0.06, 0, 0], dwell: 5.76 },
  siriusb: { frac: 0.35, pos: [19.5e6, -9.6e6, -3e6], s: [0.19, 0.03, 0], dwell: 2.88 },
  neptune: { frac: 0.4, s: [0.207, -0.035, 0], o: [-0.377, 0.132, -0.006], dwell: 2.88 },
  jupiter: { frac: 0.42, s: [0.135, -0.04, 0], o: [-0.36, 0.161, 0.006], dwell: 3.07 },
  saturnrings: { frac: 0.56, s: [0.105, 0.048, 0], o: [-0.369, -0.239, -0.159], dwell: 3.26 },
  proximacentauri: { frac: 0.35, s: [0.239, -0.034, 0], o: [-0.345, 0.112, 0.003], dwell: 2.88 },
  moonorbit: { frac: 0.52, pos: A.EARTH_CENTRE, s: [0.08, 0, 0], dwell: 2.88 },
  sun: { frac: 0.42, pos: mul(sunDir, 1.4e9), s: [0, 0.03, 0], dwell: 4.8, truePos: A.SUN_POS, trueL: [10.05, 11.55] },
  // ---- giants
  siriusa: { frac: 0.4, s: [0.145, 0.004, 0], o: [-0.281, 0.176, 0], dwell: 2.88 },
  arcturus: { frac: 0.4, s: [0.13, 0, 0], o: [-0.284, -0.004, -0.001], dwell: 2.88 },
  sgra: { frac: 0.165, s: [0.236, 0.042, 0], o: [-0.322, -0.239, 0.002], dwell: 3.84 },
  rigel: { frac: 0.4, s: [0.228, -0.012, 0], o: [-0.39, 0.085, 0.01], dwell: 2.88 },
  earthorbit: { frac: 0.6, pos: A.SUN_POS, s: [0.08, 0, 0], dwell: 3.07 },
  betelgeuse: { frac: 0.4, s: [0.228, -0.001, 0], o: [-0.13, 0.001, -0.001], dwell: 5.28 },
  vycma: { frac: 0.42, s: [0.212, 0.001, 0], o: [-0.375, 0.152, 0.004], dwell: 3.46 },
  neptuneorbit: { frac: 0.58, pos: A.SUN_POS, s: [0.08, 0, 0], dwell: 3.26 },
  heliosphere: { frac: 0.4, pos: add(A.SUN_POS, mul(A.ecliptic([Math.cos(75.4 * Math.PI / 180), Math.sin(75.4 * Math.PI / 180), -0.09]), 30 * AU)), s: [0.08, 0, 0], dwell: 3.07 },
  m87bh: { frac: 0.165, s: [0.209, 0, 0], o: [-0.15, -0.001, 0], dwell: 3.65 },
  oort: { frac: 0.5, pos: A.SUN_POS, s: [0.08, 0, 0], dwell: 3.46 },
  // ---- interstellar
  proximadistance: { frac: 0.55, pos: A.skyPos(217.4289, -62.6795, 2.1233 * LY), s: [0.06, 0.02, 0], dwell: 3.26 },
  pillars: { frac: 0.36, s: [0.212, 0, 0], o: [-0.173, -0.002, 0], dwell: 3.46, truePos: A.skyPos(274.7, -13.85, 5700 * LY) },
  crab: { frac: 0.42, s: [0.215, -0.001, 0], o: [-0.28, 0.001, 0.005], dwell: 3.26, truePos: A.skyPos(83.633, 22.014, 6500 * LY) },
  orion: { frac: 0.46, s: [0.2, 0, 0], o: [-0.22, -0.259, 0.006], dwell: 3.46, truePos: A.skyPos(83.822, -5.391, 1310 * LY) },
  localstars: { frac: 0.52, pos: A.SUN_POS, s: [0.08, 0, 0], dwell: 3.26 },
  omegacen: { frac: 0.42, s: [0.119, -0.004, 0], o: [-0.396, 0.024, 0.003], dwell: 3.07, truePos: A.skyPos(201.697, -47.48, 17710 * LY) },
  tarantula: { frac: 0.46, s: [0.185, -0.001, 0], o: [-0.304, -0.001, -0.001], dwell: 3.26, truePos: A.skyPos(84.67, -69.1, 161700 * LY), trueL: [19.8, 21.6] },
  radcliffe: { frac: 0.55, pos: add(A.SUN_POS, mul(A.galactic(165, -4), 1500 * LY)), s: [0.08, 0, 0], dwell: 2.88 },
  lmc: { frac: 0.42, s: [0.166, -0.001, 0], o: [-0.341, 0, 0.001], dwell: 3.07, truePos: A.skyPos(80.894, -69.756, 161700 * LY), trueL: [21.0, 21.65] },
  // ---- cosmic
  milkyway: { frac: 0.58, pos: GC, s: [0.06, 0.0, 0], dwell: 6.24 },
  andromeda: { frac: 0.5, s: [0.17, -0.001, 0], o: [-0.39, 0, -0.001], dwell: 3.46, truePos: M31, trueL: [21.8, 23.0] },
  localgroup: { frac: 0.55, pos: mul(M31, 0.5), s: [0.08, 0, 0], dwell: 3.46 },
  virgo: { frac: 0.4, s: [0.169, 0.001, 0], o: [-0.384, 0.001, -0.001], dwell: 3.26, truePos: A.skyPos(187.7, 12.39, 54e6 * LY), trueL: [23.7, 24.6] },
  laniakea: { frac: 0.52, pos: A.skyPos(200, -40, 160e6 * LY), s: [0.07, 0, 0], dwell: 3.65 },
  bootesvoid: { frac: 0.25, pos: A.skyPos(222.5, 46, 740e6 * LY), s: [0.2, 0.02, 0], dwell: 3.26 },
  sloanwall: { frac: 0.5, pos: A.skyPos(180, 2, 1.0e9 * LY), s: [0.12, 0.02, 0], dwell: 3.26 },
  cosmicweb: { frac: 0.6, pos: A.SUN_POS, s: [0.06, 0, 0], dwell: 5.76 },
  herculescorona: { frac: 0.3, pos: add(A.SUN_POS, mul(A.galactic(88, 63), 15.6e9 * LY)), s: [0.2, 0.04, 0], dwell: 3.26 },
  universe: { frac: 0.485, pos: A.SUN_POS, s: [0.07, 0, 0], dwell: 4.8 },
};

// Camera orientation keys: [L, quaternion]. Eased between keys, plus the engine's slow sway.
const proxAcross = (() => { // Sun to Proxima laid across the frame, ecliptic north roughly up
  const d = A.radec(217.4289, -62.6795), n = A.ecliptic([0, 0, 1]);
  const up = A.norm(A.sub(n, mul(d, A.dot(n, d))));
  return [A.cross(d, up), up]; // forward, up
})();
export const TURNS = [
  [-17.6, look(45, -8)], [-5.4, look(45, -8)], [-4.7, look(45, -9)], [-3.6, look(45, -22)],
  [-1.6, look(45, -27)], [-0.35, look(45, -33)], [0.5, look(80, -3.2)], [1.1, look(80, -3.4)], [1.8, look(70, -3.6)], [2.35, look(55, -4)],
  [2.8, look(45, -6)], [3.3, look(45, -7)], [4.0, look(45, -11)], [4.4, look(40, -16)],
  [4.85, look(22, -36)], [5.7, look(0, -84)], [6.35, look(0, -64)], [6.9, look(0, -56)],
  [7.5, look(0, -46)], [8.2, ecliptic(150, -12)], [9.2, ecliptic(156, -24)], [11.9, ecliptic(160, -26)],
  [13.2, ecliptic(166, -33)], [14.6, ecliptic(166, -20)], [16.2, ecliptic(166, -20)],
  [16.85, lookQ(proxAcross)], [17.1, lookQ(proxAcross)], [18.1, galactic(40, -20)], [19.3, galactic(0, -18)],
  [20.2, galactic(-24, -30)], [21.2, galactic(-8, -52)], [22.0, galactic(4, -40)], [23.2, galactic(200, -18)],
  [24.4, galactic(200, -20)], [25.0, galactic(250, -10)], [25.4, galactic(330, -30)], [27.4, galactic(350, -28)],
];
function lookQ([fwd, up]) { return orient.along(fwd, up); }

// Slow stretches where there is nothing, on purpose: [L0, L1, seconds].
export const VOIDS = [
  [-17.3, -14.6, 2.5], [-13.2, -9.8, 8], [13.2, 16.4, 7], [21.7, 23.0, 2],
];
export const END_HOLD = 13;
