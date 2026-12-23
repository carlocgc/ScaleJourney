// Finds visitors that would share the same space, or hide a subject at its own stop. node tools/overlap.mjs [minimum L]
import { makeJourney } from '../js/engine.js';
import { OBJECTS } from '../js/data.js';
import { SHOTS, TURNS, VOIDS, END_HOLD } from '../js/shots.js';
const J = makeJourney(OBJECTS, SHOTS, TURNS, VOIDS, END_HOLD), from = Number(process.argv[2] ?? 6);
export const OPEN = new Set(['moonorbit', 'earthorbit', 'neptuneorbit', 'heliosphere', 'oort', 'proximadistance', 'localstars', 'radcliffe', 'milkyway', 'localgroup', 'laniakea', 'cosmicweb', 'universe', 'bootesvoid', 'sloanwall', 'herculescorona', 'niledelta']);
const K = { sgra: 3, m87bh: 3, saturnrings: 1 }, S = J.stops.filter(s => s.L > from && !OPEN.has(s.id)), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
for (const s of S) { // at each stop: who else is big enough to see, how near is it, and does it cross the subject on screen
  const pose = J.pose(s.t), P = J.place(s.id, s.L), f = J.project(J.toFrame(P, pose)), out = [];
  for (const o of S) { if (o === s) continue; const Q = J.place(o.id, s.L), r = o.size / 2 * (K[o.id] ?? 1), R = s.size / 2 * (K[s.id] ?? 1), gap = (dist(P, Q) - r - R) / Math.min(o.size, s.size), g = J.project(J.toFrame(Q, pose)), fr = o.size / pose.W;
    if (fr < 0.01 || g.behind) continue; const sep = Math.hypot(f.x - g.x, f.y - g.y) - (r / pose.W * g.k + R / pose.W); if (Math.abs(g.x) - r / pose.W * g.k > 0.5) continue; if (gap < 0.05 || sep < 0) out.push(`${o.id}${gap < 0.05 ? ' INTERSECTS' : ''} sep ${sep.toFixed(3)} at (${g.x.toFixed(2)}, ${g.y.toFixed(2)}) size ${fr.toFixed(3)}`); }
  if (out.length) console.log(s.id.padEnd(16), out.join('; '));
}
