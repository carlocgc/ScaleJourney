// Sky geometry: where things really are, seen from the Great Pyramid on the film's date.
// World axes: x east, y up (local zenith at Giza), z south. Pure maths, no Three.js.

export const AU = 1.495978707e11;
export const LY = 9.4607304725808e15;
export const PC = 3.0856775814913673e16;
export const R_EARTH = 6.3710e6;
export const GIZA = { lat: 29.9792, lon: 31.1342 };

// Winter solstice afternoon: Sun in the south-west, raking light across the plateau.
export const FILM_DATE = Date.UTC(2026, 11, 21, 12, 40);

const D = Math.PI / 180;
const days = FILM_DATE / 86400000 + 2440587.5 - 2451545.0; // days since J2000
export const LST = (((280.46061837 + 360.98564736629 * days + GIZA.lon) % 360) + 360) % 360;
export const OBLIQUITY = 23.4393 * D;

/** ICRS right ascension and declination (degrees) to a world unit vector. */
export function radec(ra, dec) {
  const H = (LST - ra) * D, d = dec * D, p = GIZA.lat * D;
  const east = -Math.cos(d) * Math.sin(H);
  const up = Math.sin(p) * Math.sin(d) + Math.cos(p) * Math.cos(d) * Math.cos(H);
  const north = Math.cos(p) * Math.sin(d) - Math.sin(p) * Math.cos(d) * Math.cos(H);
  return [east, up, -north];
}

/** ICRS Cartesian vector to world. */
export function icrs(v) {
  const [X, Y, Z] = ICRS_AXES;
  return [0, 1, 2].map(i => X[i] * v[0] + Y[i] * v[1] + Z[i] * v[2]);
}
export const ICRS_AXES = [radec(0, 0), radec(90, 0), radec(0, 90)];

/** Ecliptic Cartesian (J2000) to world. */
export function ecliptic(v) {
  const c = Math.cos(OBLIQUITY), s = Math.sin(OBLIQUITY);
  return icrs([v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]]);
}

/** Galactic longitude and latitude (degrees) to world unit vector. */
export function galactic(l, b) {
  const L = l * D, B = b * D;
  const g = [Math.cos(B) * Math.cos(L), Math.cos(B) * Math.sin(L), Math.sin(B)];
  // Transpose of the ICRS->galactic matrix (ESA Hipparcos vol. 1, eq. 1.5.11)
  return icrs([
    -0.0548755604 * g[0] + 0.4941094279 * g[1] - 0.8676661490 * g[2],
    -0.8734370902 * g[0] - 0.4448296300 * g[1] - 0.1980763734 * g[2],
    -0.4838350155 * g[0] + 0.7469822445 * g[1] + 0.4559837762 * g[2],
  ]);
}

// JPL approximate Keplerian elements, valid 1800-2050 (Standish, ssd.jpl.nasa.gov/planets/approx_pos.html)
// a [AU], e, I, L, long. of perihelion, long. of node [deg], each with its rate per century.
export const PLANETS = {
  mercury: [0.38709927, 0.20563593, 7.00497902, 252.25032350, 77.45779628, 48.33076593, 3.7e-7, 1.906e-5, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  venus: [0.72333566, 0.00677672, 3.39467605, 181.97909950, 131.60246718, 76.67984255, 3.9e-6, -4.107e-5, -0.00078890, 58517.81538729, 0.00268329, -0.27769418],
  earth: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 5.62e-6, -4.392e-5, -0.01294668, 35999.37244981, 0.32327364, 0],
  mars: [1.52371034, 0.09339410, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 1.847e-5, 7.882e-5, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  jupiter: [5.20288700, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -1.1607e-4, -1.3253e-4, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -5.0991e-4, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
  uranus: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.95427630, 74.01692503, -0.00196176, -4.397e-5, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
  neptune: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574, 2.6291e-4, 5.105e-5, 3.5372e-4, 218.45945325, -0.32241464, -0.00508664],
};
const T = days / 36525;

function elements(name) {
  const p = PLANETS[name];
  return Array.from({ length: 6 }, (_, i) => p[i] + p[i + 6] * T);
}
function onOrbit([a, e, I, , peri, node], E) {
  const w = (peri - node) * D, O = node * D, i = I * D;
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(w), sw = Math.sin(w), cO = Math.cos(O), sO = Math.sin(O), ci = Math.cos(i), si = Math.sin(i);
  return ecliptic([
    (cw * cO - sw * sO * ci) * x + (-sw * cO - cw * sO * ci) * y,
    (cw * sO + sw * cO * ci) * x + (-sw * sO + cw * cO * ci) * y,
    sw * si * x + cw * si * y,
  ]).map(v => v * AU);
}

/** Heliocentric position on the film's date, metres, world axes. */
export function planet(name) {
  const el = elements(name), e = el[1];
  const M = ((el[3] - el[4]) % 360) * D;
  let E = M;
  for (let k = 0; k < 12; k++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return onOrbit(el, E);
}
/** Closed orbit polyline, metres, heliocentric, world axes. */
export function orbit(name, n = 512) {
  const el = elements(name);
  return Array.from({ length: n + 1 }, (_, k) => onOrbit(el, (k / n) * 2 * Math.PI));
}

export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const norm = a => mul(a, 1 / len(a));
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Fixed addresses, metres, world axes. The origin is the quark, on a hand 1.1 m above the plateau;
// that offset is far below double precision at these distances, so Giza and the origin coincide.
export const EARTH_CENTRE = [0, -R_EARTH, 0];
const earthHelio = planet('earth');
export const SUN_POS = add(EARTH_CENTRE, mul(earthHelio, -1));
export const SUN_DIR = norm(SUN_POS);
export const fromSun = v => add(SUN_POS, v);
/** Position of something at RA, Dec (deg) and distance in metres from the Sun. */
export const skyPos = (ra, dec, dist) => add(SUN_POS, mul(radec(ra, dec), dist));

/** Moon: Meeus low-precision geocentric position (about 0.3 degrees). */
export const MOON_POS = (() => {
  const s = a => Math.sin(a * D);
  const lon = 218.32 + 481267.881 * T + 6.29 * s(135.0 + 477198.87 * T) - 1.27 * s(259.3 - 413335.36 * T)
    + 0.66 * s(235.7 + 890534.22 * T) + 0.21 * s(269.9 + 954397.74 * T);
  const lat = 5.13 * s(93.3 + 483202.02 * T) + 0.28 * s(228.2 + 960400.89 * T);
  const v = [Math.cos(lat * D) * Math.cos(lon * D), Math.cos(lat * D) * Math.sin(lon * D), Math.sin(lat * D)];
  return add(EARTH_CENTRE, mul(ecliptic(v), 3.84399e8));
})();
