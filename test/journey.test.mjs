// node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { OBJECTS } from '../js/data.js';
import { SHOTS, TURNS, VOIDS, END_HOLD } from '../js/shots.js';
import { makeJourney, CAM_DIST } from '../js/engine.js';
import { UNITS, natural, sci, inUnit, niceBar } from '../js/format.js';
import { comparison, speckTime } from '../js/ui.js';
import { choose, STEPS, pace, LITE_STEPS, START } from '../js/render/governor.js';
import { LITE, LIGHTER } from '../js/quality.js';
import { share } from '../js/render/atoms.js';
import { CREDITS, creditsHTML, creditsMarkdown } from '../js/credits.js';
import { AU, LY, PC, len, sub, planet, SUN_POS, SUN_DIR, EARTH_CENTRE, radec } from '../js/astro.js';

const J = makeJourney(OBJECTS, SHOTS, TURNS, VOIDS, END_HOLD);
const byId = Object.fromEntries(OBJECTS.map(o => [o.id, o]));
const near = (a, b, rel, msg) => assert.ok(Math.abs(a - b) <= Math.abs(b) * rel, `${msg ?? ''} ${a} vs ${b}`);

test('sizes are sorted, unique and positive', () => {
  for (let i = 1; i < OBJECTS.length; i++) assert.ok(OBJECTS[i].size > OBJECTS[i - 1].size, `${OBJECTS[i].id} after ${OBJECTS[i - 1].id}`);
  assert.equal(new Set(OBJECTS.map(o => o.id)).size, OBJECTS.length);
  assert.ok(OBJECTS[0].size <= 1e-18 && OBJECTS.at(-1).size > 8e26);
});

test('every entry is complete and sourced', () => {
  const tags = ['measured', 'estimated', 'upper limit', 'disputed'], looks = ['real', 'visualisation', 'illustrative', 'enhanced'];
  for (const o of OBJECTS) {
    assert.ok(o.name && o.dim && o.fact, o.id);
    assert.ok(tags.includes(o.tag) && looks.includes(o.look), `${o.id} tag or look`);
    assert.ok(['spine', 'visitor', 'place'].includes(o.kind), o.id);
    assert.ok(UNITS[o.unit], `${o.id} unit`);
    for (const [label, url] of [o.src, ...(o.more ?? [])]) assert.ok(label.length > 3 && /^https?:\/\/[^ ]+\.[^ ]+/.test(url), `${o.id} source`);
    if (o.range) assert.ok(o.range[0] <= o.size && o.size <= o.range[1], `${o.id} lies inside its range`);
    if (o.size < 3.8e-7) assert.equal(o.look, 'visualisation', `${o.id} is below visible light`);
    assert.ok(SHOTS[o.id], `${o.id} has a shot`);
  }
  assert.equal(Object.keys(SHOTS).length, OBJECTS.length);
});

test('units convert correctly', () => {
  near(UNITS['light-years'], 299792458 * 365.25 * 86400, 1e-12);
  near(PC / LY, 3.261563777, 1e-9); near(AU, 149597870700, 1e-12);
  assert.equal(inUnit(1.6815e-15, 'fm'), '1.68 fm');
  assert.equal(natural(0.0427), '4.27 cm');
  assert.equal(natural(12742e3, 5), '12,742 km');
  assert.equal(natural(2 * AU), '299 million km');
  assert.equal(sci(3.4e-10), '3.4 × 10<sup>−10</sup>');
  for (const o of OBJECTS) near(Number((o.size / UNITS[o.unit]).toPrecision(15)) * UNITS[o.unit], o.size, 1e-12, o.id);
  for (let L = -18; L < 28; L += 0.13) { const b = niceBar(10 ** L); assert.ok(b <= 10 ** L * 1.0001 && b > 10 ** L * 0.39); assert.ok(natural(b, 1)); }
});

test('comparisons use something already seen, and come from the data', () => {
  for (const o of OBJECTS) if (o.cmp) {
    const [ref, sentence] = o.cmp;
    assert.ok(byId[ref], `${o.id} compares with ${ref}`);
    assert.ok(J.byId[ref].t < J.byId[o.id].t, `${o.id}: ${ref} has been seen`);
    assert.ok(o.size > byId[ref].size && sentence.includes('{n}'), o.id);
  }
  assert.equal(comparison(byId.sun, byId), '109 Earths across');
});

test('on-screen size is real size / view width, through the actual camera', () => {
  for (const s of J.stops) {
    const pose = J.pose(s.t), P = J.place(s.id, pose.L), r = byId[s.id].size / 2;
    // Two world points, one radius either side of the centre, across the camera
    const [a, b] = [-r, r].map(d => J.project(J.toFrame(P.map((v, i) => v + pose.B[0][i] * d), pose)));
    near(b.x - a.x, byId[s.id].size / pose.W, 0.015, `${s.id} at its stop`);
    near(byId[s.id].size / pose.W, s.frac, 0.002, `${s.id} framing`);
  }
});

test('each subject lands where the shot asks', () => {
  for (const s of J.stops) {
    const pose = J.pose(s.t), f = J.toFrame(J.place(s.id, pose.L), pose), want = s.s ?? [0.15, 0, 0];
    for (const k of [0, 1]) assert.ok(Math.abs(f[k] - want[k]) < 0.004, `${s.id} axis ${k}: ${f[k]} vs ${want[k]}`);
  }
});

test('the zoom always moves outward, smoothly, from 1e-18 to 1e27 m', () => {
  const dt = 1 / 60; let L0 = J.pose(0).L, v0 = null;
  assert.ok(10 ** L0 < 3e-18 && J.pose(J.duration).W > 1e27);
  for (let t = dt; t <= J.duration; t += dt) {
    const L = J.time.tToL(t), v = (L - L0) / dt;
    assert.ok(v > 0, `stopped at t=${t}`);
    if (v0 !== null) assert.ok(Math.abs(v - v0) < 0.02, `speed jumps at t=${t}: ${v0} to ${v}`);
    L0 = L; v0 = v;
  }
  for (const s of J.stops) near(J.time.LToT(J.time.tToL(s.t)), s.t, 1e-5);
});

test('float32 is enough on the GPU: positions round to under 1/50 of a pixel', () => {
  let worst = 0;
  for (let t = 0; t < J.duration; t += 0.05) {
    const pose = J.pose(t);
    for (const s of J.stops) {
      const frac = s.size / pose.W; if (frac < 3e-4 || frac > 40) continue;
      const f = J.toFrame(J.place(s.id, pose.L), pose); if (Math.abs(f[0]) > 20 || Math.abs(f[1]) > 20) continue;
      for (const v of f) if (Math.abs(v) < 1) worst = Math.max(worst, Math.abs(v - Math.fround(v)) * 1920);
    }
  }
  assert.ok(worst < 0.02, `worst rounding ${worst} px`);
});

test('no jitter: subjects move smoothly from frame to frame', () => {
  const dt = 1 / 60, hist = {}; let worst = [0];
  for (let t = 0; t < J.duration - 1; t += dt) {
    const pose = J.pose(t);
    for (const s of J.stops) {
      const frac = s.size / pose.W; if (frac < 5e-4 || frac > 3) { delete hist[s.id]; continue; }
      const p = J.project(J.toFrame(J.place(s.id, pose.L), pose)); if (p.behind || Math.abs(p.x) > 0.6 || Math.abs(p.y) > 0.4) { delete hist[s.id]; continue; }
      const h = hist[s.id] ??= []; h.push(p.x * 1920); if (h.length > 4) h.shift();
      if (h.length === 4) { const j = Math.abs(h[3] - 3 * h[2] + 3 * h[1] - h[0]); if (j > worst[0]) worst = [j, s.id, t]; } // third difference: what the eye reads as a shake
    }
  }
  assert.ok(worst[0] < 1, `jerk ${worst}`);
});

test('the sky is where it should be on the film date', () => {
  near(len(sub(SUN_POS, EARTH_CENTRE)) / AU, 0.9838, 0.001);
  assert.ok(Math.abs(Math.asin(SUN_DIR[1]) * 57.2958 - 23.1) < 1, 'winter afternoon Sun');
  assert.ok(Math.abs(Math.asin(radec(37.95, 89.26)[1]) * 57.2958 - 29.98) < 1, 'Polaris stands at the latitude of Giza');
  near(len(planet('jupiter')) / AU, 5.2, 0.05); near(len(planet('neptune')) / AU, 30.07, 0.02);
  assert.ok(CAM_DIST > 2);
});

test('assets named in the code exist', () => {
  const dir = new URL('../js/objects/', import.meta.url);
  for (const f of ['index', ...[...readFileSync(new URL('index.js', dir), 'utf8').matchAll(/import\('\.\/([\w-]+)\.js'\)/g)].map(m => m[1])]) {
    const url = new URL(`${f}.js`, dir); assert.ok(existsSync(url), f);
    for (const m of readFileSync(url, 'utf8').matchAll(/\.(?:tex|bin|json)\('([^'$]+)'/g)) assert.ok(existsSync(new URL(`../assets/${m[1]}`, import.meta.url)), `${f}: ${m[1]}`);
  }
});

test('a marker takes over at one pixel, and never for what is still visible at the end', () => {
  const end = J.pose(J.duration).W;
  for (const s of J.stops) { const t = speckTime(J, s.size); if (t === Infinity) assert.ok(s.size / end * 1920 > 1, s.id); else { const px = s.size / J.pose(t).W * 1920; assert.ok(px > 1 && px < 1.6, `${s.id}: ${px}`); } }
  assert.equal(speckTime(J, J.stops.at(-1).size), Infinity);
});

test('the resolution guard drops when a frame is late, recovers only with room to spare, and never swings between two sizes', () => {
  assert.equal(choose(0, 8), 0); assert.equal(choose(0, 20), 1); assert.equal(choose(STEPS.length - 1, 99), STEPS.length - 1); assert.equal(choose(2, 3), 1);
  for (let i = 1; i < STEPS.length; i++) for (let full = 2; full < 60; full += 0.5) { // cost follows the pixel count
    const at = k => full * STEPS[k] ** 2; if (choose(i, at(i)) < i) assert.ok(choose(i - 1, at(i - 1)) < i, `${full} ms at step ${i}`);
  }
});

/** Runs the phone guard for `seconds` on a device that needs `full` ms for a full-size frame, on a 60 Hz screen. Returns the sizes used, in order. */
const phone = (full, seconds) => { let s = { step: START, good: 0, tried: false, wall: -1, until: 0 }; const used = [s.step]; for (let t = 0; t < seconds;) { const ms = Math.max(1, Math.ceil(full * LITE_STEPS[s.step] ** 2 / 16.7)) * 16.7; t += 32 * ms / 1000; s = pace(s, ms, t); if (s.step !== used.at(-1)) used.push(s.step); } return used; };

test('on phones the guard finds the right size from frame times alone, and does not hunt', () => {
  assert.deepEqual(phone(5, 60), [3, 2, 1, 0]); // a fast phone climbs to full size and stays
  const slow = phone(300, 60); assert.equal(slow.at(-1), LITE_STEPS.length - 1); assert.deepEqual(slow, [...slow].sort((a, b) => a - b)); // a slow one only goes down
  for (let full = 5; full < 400; full += 5) { const n = phone(full, 360).length; assert.ok(n <= 24, `${full} ms: ${n} changes in six minutes`); }
});

test('phones get a lighter copy of every heavy file, and desktops are untouched', () => {
  const root = new URL('../assets/', import.meta.url), list = d => ['models', 'tex', 'data'].flatMap(k => readdirSync(new URL(`${d}${k}/`, root)).map(f => `${k}/${f}`));
  const full = list('').filter(f => LIGHTER.test(f)).sort(), lite = list('lite/').sort(); assert.deepEqual(lite, full); assert.equal(LITE, false);
  const size = (d, l) => l.reduce((n, f) => n + statSync(new URL(d + f, root)).size, 0); assert.ok(size('lite/', lite) < 0.4 * size('', full));
});

test('atoms too small to tell apart are thinned out, but never the ones you can see', () => {
  assert.equal(share(4), 1); assert.ok(share(1) < 0.2); assert.ok(share(0) > 0);
});

test('the credits name every borrowed shape and picture, over https, and escape what they print', () => {
  const html = creditsHTML(OBJECTS), rows = CREDITS.flatMap(([, r]) => r); assert.ok(rows.length > 35);
  for (const [what, who, url, licence] of rows) { assert.match(url, /^https:\/\//, what); assert.ok(who && (licence || url.includes('rcsb.org')), what); }
  for (const w of ['Ant', 'Bee', 'Burj', '67P', 'Eiffel', 'Elephant', 'Person', 'Saturn V', 'Tardigrade', 'Whale', 'Ceres', 'microwave', 'Crab', 'Earth', 'Giza', 'Jupiter', 'Magellanic', 'Andromeda', 'Moon', 'Orion', 'Pillars', 'Tarantula']) assert.ok(html.includes(w), w);
  for (const o of OBJECTS) assert.ok(html.includes(o.src[1].replaceAll('&', '&amp;')), o.id);
});

test('the licence list in assets matches the credits', () => {
  assert.equal(readFileSync(new URL('../assets/LICENSES.md', import.meta.url), 'utf8').replaceAll('\r\n', '\n'), creditsMarkdown(), 'run: node tools/credits.mjs');
});

test('nothing is fetched from another site', () => {
  for (const f of ['index.html', 'css/style.css', 'js/main.js', 'js/world.js', 'js/ui.js']) assert.doesNotMatch(readFileSync(new URL('../' + f, import.meta.url), 'utf8').replaceAll('http://www.w3.org', ''), /https?:\/\//, f);
});
