// The zoom. Pure maths in doubles; no Three.js, so the tests can run it in Node.
//
// L      = log10(view width in metres). The film is one monotonic function L(t).
// W      = 10^L, the width of the view at the focal plane, metres.
// Frame  = camera space scaled by 1/W: x right, y up, z towards the camera, and the look-at
//          point at 0. The frame is 1 unit wide, so an object's width in it is size / W.
import { ecliptic, galactic, cross, norm } from './astro.js';

const D = Math.PI / 180;
export const HFOV = 22 * D;                            // a long lens: little perspective distortion
export const CAM_DIST = 0.5 / Math.tan(HFOV / 2);      // camera distance in view widths

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a, b, x) => { const u = clamp((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const smoother = u => u * u * u * (u * (6 * u - 15) + 10);

// ---- quaternions [x, y, z, w] and 3x3 bases -------------------------------------------------
/** Yaw about world up (positive looks west of north), then pitch (negative looks down), then roll. */
export function look(yaw, pitch, roll = 0) {
  const q = (ax, a) => { const s = Math.sin(a * D / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a * D / 2)]; };
  return qmul(qmul(q([0, 1, 0], yaw), q([1, 0, 0], pitch)), q([0, 0, 1], roll));
}
/** Camera looking along `fwd` with `up` as near vertical as possible. */
export function lookAlong(fwd, up) {
  const z = norm(fwd).map(v => -v), x = norm(cross(up, z)), y = cross(z, x);
  return fromBasis(x, y, z);
}
function qmul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
}
function fromBasis(x, y, z) {
  const t = x[0] + y[1] + z[2];
  if (t > 0) { const s = 2 * Math.sqrt(1 + t); return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  if (x[0] > y[1] && x[0] > z[2]) { const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]); return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  if (y[1] > z[2]) { const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]); return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1]); return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}
function slerp(a, b, t) {
  let c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (c < 0) { b = b.map(v => -v); c = -c; }
  if (c > 0.99999) { const r = a.map((v, i) => v + (b[i] - v) * t), n = Math.hypot(...r); return r.map(v => v / n); }
  const th = Math.acos(c), s = Math.sin(th), u = Math.sin((1 - t) * th) / s, v = Math.sin(t * th) / s;
  return a.map((x, i) => x * u + b[i] * v);
}
/** Camera axes in world space: rows are right, up, back. */
export function basis([x, y, z, w]) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w)],
    [2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w)],
    [2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]];
}
const toCam = (B, v) => B.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
const toWorld = (B, v) => [0, 1, 2].map(i => B[0][i] * v[0] + B[1][i] * v[1] + B[2][i] * v[2]);

// ---- monotone cubic interpolation (Fritsch-Carlson): C1 and never overshoots -----------------
function pchip(xs, ys) {
  const n = xs.length, h = [], d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) { h[i] = xs[i + 1] - xs[i]; d[i] = (ys[i + 1] - ys[i]) / h[i]; }
  m[0] = 0; m[n - 1] = 0;
  for (let i = 1; i < n - 1; i++) {
    if (d[i - 1] * d[i] <= 0) m[i] = 0;
    else { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); }
  }
  return x => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const k = (lo + hi) >> 1; if (xs[k] <= x) lo = k; else hi = k; }
    const t = (x - xs[lo]) / h[lo], t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[lo] + (t3 - 2 * t2 + t) * h[lo] * m[lo] + (-2 * t3 + 3 * t2) * ys[hi] + (t3 - t2) * h[lo] * m[hi];
  };
}

// ---- timeline --------------------------------------------------------------------------------
const CRUISE = 1.9;                                    // seconds per decade with nothing to see
/**
 * dt/dL is a cruise term, plus a bump of area `dwell` at every stop, plus slow stretches (`voids`:
 * [L0, L1, seconds]). It is strictly positive and smooth, so L(t) is smooth and never stops.
 */
export function makeTimeline(stops, voids, endHold) {
  const Ls = stops.map(s => s.L), last = Ls[Ls.length - 1];
  const bumps = stops.map((s, i) => {
    const gap = Math.min(i ? s.L - Ls[i - 1] : 1, i < Ls.length - 1 ? Ls[i + 1] - s.L : 1);
    return { L: s.L, area: s.dwell, w: clamp(gap * 0.42, 0.012, 0.3) };
  });
  const L0 = Ls[0] - 0.03, L1 = last + 0.035, N = 60000, h = (L1 - L0) / N;
  const rate = L => {
    let r = CRUISE;
    for (const b of bumps) {
      const u = (L - b.L) / b.w;
      if (u > -12 && u < 12) { const c = Math.cosh(u); r += b.area / (2 * b.w * c * c); }
    }
    for (const [a, b, s] of voids) r += s / (b - a) * smooth(a, a + (b - a) * 0.3, L) * (1 - smooth(b - (b - a) * 0.3, b, L)) / 0.7;
    return r + endHold / 0.05 * smooth(last - 0.02, last + 0.03, L);
  };
  const T = new Float64Array(N + 1);
  for (let i = 0; i < N; i++) T[i + 1] = T[i] + h * rate(L0 + (i + 0.5) * h);
  // Resample L evenly in time and average it over about a second, so no approach ever brakes hard.
  // Averaging a rising function keeps it rising.
  const duration = T[N], M = Math.ceil(duration * 60), dt = duration / M, raw = new Float64Array(M + 1), S = new Float64Array(M + 1), V = new Float64Array(M + 1);
  for (let i = 0, k = 0; i <= M; i++) { const t = i * dt; while (k < N - 1 && T[k + 1] < t) k++; raw[i] = L0 + h * (k + (t - T[k]) / (T[k + 1] - T[k])); }
  const sigma = 0.62 / dt, K = Math.ceil(sigma * 3.2), g = Array.from({ length: 2 * K + 1 }, (_, i) => Math.exp(-0.5 * ((i - K) / sigma) ** 2)), sum = g.reduce((a, b) => a + b);
  const at = i => i < 0 ? 2 * raw[0] - raw[-i] : i > M ? 2 * raw[M] - raw[2 * M - i] : raw[i];
  for (let i = 0; i <= M; i++) { let v = 0; for (let k = -K; k <= K; k++) v += g[k + K] * at(i + k); S[i] = v / sum; }
  for (let i = 0; i <= M; i++) V[i] = (S[Math.min(M, i + 1)] - S[Math.max(0, i - 1)]) / (Math.min(M, i + 1) - Math.max(0, i - 1));
  const tToL = t => {
    const x = clamp(t / dt, 0, M), i = Math.min(M - 1, Math.floor(x)), u = x - i, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * S[i] + (u3 - 2 * u2 + u) * V[i] + (-2 * u3 + 3 * u2) * S[i + 1] + (u3 - u2) * V[i + 1];
  };
  return {
    duration, tToL,
    LToT(L) { let a = 0, b = duration; for (let k = 0; k < 52; k++) { const m = (a + b) / 2; if (tToL(m) < L) a = m; else b = m; } return (a + b) / 2; },
  };
}

// ---- the journey ----------------------------------------------------------------------------
const eclCam = (azimuth, lat) => {
  const n = ecliptic([0, 0, 1]), f = ecliptic([Math.cos(azimuth * D) * Math.cos(lat * D), Math.sin(azimuth * D) * Math.cos(lat * D), Math.sin(lat * D)]);
  return lookAlong(f, n);
};
const galCam = (l, b, tilt = 0) => {
  const n = galactic(0, 90), f = galactic(l, b), side = galactic(l + 90, 0);
  return lookAlong(f, norm(n.map((v, i) => v + Math.tan(tilt * D) * side[i])));
};
export const orient = { look, along: lookAlong, ecliptic: eclCam, galactic: galCam };

/**
 * objects: data entries. shots: { [id]: { frac, s, o, pos, dwell, truePos, trueL } }
 * turns:   [[L, quaternion]] camera orientation keys.
 */
export function makeJourney(objects, shots, turns, voids = [], endHold = 12) {
  const stops = objects.map(o => {
    const shot = shots[o.id];
    if (!shot) throw new Error(`no shot for ${o.id}`);
    return { id: o.id, kind: o.kind, size: o.size, ...shot, L: Math.log10(o.size / shot.frac), dwell: shot.dwell ?? 3.2 };
  }).sort((a, b) => a.L - b.L);
  const time = makeTimeline(stops, voids, endHold);
  for (const s of stops) s.t = time.LToT(s.L);

  function orientation(L) {
    if (L <= turns[0][0]) return turns[0][1];
    for (let i = 1; i < turns.length; i++) if (L <= turns[i][0]) {
      const u = (L - turns[i - 1][0]) / (turns[i][0] - turns[i - 1][0]);
      return slerp(turns[i - 1][1], turns[i][1], smoother(u));
    }
    return turns[turns.length - 1][1];
  }
  // A slow drift of the camera around its subject, so near things slide over far ones.
  const sway = t => look(3.2 * Math.sin(t * 0.131) + 1.4 * Math.sin(t * 0.0573 + 1), 1.1 * Math.sin(t * 0.097 + 2));
  const camera = (L, t, yaw = 0, pitch = 0) => qmul(qmul(orientation(L), sway(t)), look(yaw, pitch));

  // Where the origin sits in the frame at each stop. Interpolating that, rather than world
  // positions, keeps every move smooth in screen space across 45 decades.
  for (const s of stops) {
    const B = basis(camera(s.L, s.t)), W = 10 ** s.L, at = s.s ?? [0.15, 0, 0];
    if (s.pos) {
      const p = toCam(B, s.pos);
      s.origin = [at[0] - p[0] / W, at[1] - p[1] / W, (at[2] ?? 0) - p[2] / W];
    } else {
      s.origin = [...(s.o ?? [-0.14, -0.02, 0])];
      const v = [at[0] - s.origin[0], at[1] - s.origin[1], (at[2] ?? 0) - s.origin[2]].map(x => x * W);
      s.pos = toWorld(B, v);
    }
  }
  const ox = [0, 1, 2].map(k => pchip(stops.map(s => s.L), stops.map(s => s.origin[k])));
  const byId = Object.fromEntries(stops.map(s => [s.id, s]));

  /** Camera at film time t. `yaw` and `pitch` are the viewer's own look-around, in degrees. */
  function pose(t, yaw = 0, pitch = 0) {
    const L = time.tToL(t), W = 10 ** L, q = camera(L, t, yaw, pitch), B = basis(q);
    const o = ox.map(f => f(L));
    return { t, L, W, q, B, origin: o, C: toWorld(basis(camera(L, t)), o.map(v => -v * W)) };
  }
  /** World position of an object when the view is 10^L wide. Only `truePos` visitors ever move. */
  function place(id, L) {
    const s = byId[id];
    if (!s.truePos) return s.pos;
    const [a, b] = s.trueL ?? [s.L + 0.35, Math.log10(Math.hypot(...s.truePos)) + 0.25];
    const u = smooth(a, b, L);
    if (u <= 0) return s.pos;
    // Travel along a constant direction change and a logarithmic distance, so it reads as motion at every scale
    const ra = Math.hypot(...s.pos), rb = Math.hypot(...s.truePos), r = ra * (rb / ra) ** u;
    const dir = norm(s.pos.map((v, i) => v / ra * (1 - u) + s.truePos[i] / rb * u));
    return dir.map(v => v * r);
  }
  /** World point to frame coordinates, before perspective. Exact in doubles; cast to float after this. */
  const toFrame = (P, pose) => toCam(pose.B, [P[0] - pose.C[0], P[1] - pose.C[1], P[2] - pose.C[2]]).map(v => v / pose.W);
  /** Frame coordinates to screen: x in [-0.5, 0.5] across the width, y on the same scale. */
  const project = f => { const k = CAM_DIST / (CAM_DIST - f[2]); return { x: f[0] * k, y: f[1] * k, k, behind: f[2] >= CAM_DIST }; };

  return { stops, byId, time, duration: time.duration, pose, place, toFrame, project, orientation };
}
