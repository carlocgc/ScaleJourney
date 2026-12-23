import * as THREE from '../vendor/three.module.js';
import { makeJourney, smooth, CAM_DIST } from './engine.js';
import { OBJECTS } from './data.js';
import { SHOTS, TURNS, VOIDS, END_HOLD } from './shots.js';
import { Pipeline, U } from './render/pipeline.js';
import { Governor, FrameGovernor, LITE_STEPS, START } from './render/governor.js';
import { LITE, density, lift } from './quality.js';
import { touch, stayAwake, survive } from './touch.js';
import { World } from './world.js';
import { UI } from './ui.js';
import { mood } from './mood.js';
import { STAGES } from './objects/index.js';

const $ = id => document.getElementById(id), body = document.body;
const params = new URLSearchParams(location.search);

async function boot() {
  const J = makeJourney(OBJECTS, SHOTS, TURNS, VOIDS, END_HOLD);
  const pipe = new Pipeline($('view')), world = new World(J, pipe), ui = new UI(J, OBJECTS);
  const film = { t: 0, goal: null, playing: !matchMedia('(prefers-reduced-motion: reduce)').matches, yaw: 0, pitch: 0, look: false, held: false, clock: 0, vel: 0 };
  const start = LITE ? survive($('view'), film, () => fatal('This device ran out of graphics memory. Closing other tabs may help.')) : 0;
  const ctx = { J, pipe, world, ui, U, film, data: ui.data, ready: [], onFrame: [] };

  const fixed = Number(params.get('dpr'));
  const resize = () => { // to raise the picture, draw a taller one and let its top run off the screen, undrawn
    const up = lift(innerWidth, innerHeight), h = innerHeight + 2 * up, st = $('view').style; pipe.show = innerHeight / h;
    if (up) { st.top = `${-2 * up}px`; st.height = `${h}px`; st.bottom = 'auto'; pipe.words = [[0.03, 80 / h, 0.8, 350 / h], [0.5, pipe.show - 70 / h, 0.97, pipe.show - 10 / h]]; } else { st.top = st.height = st.bottom = ''; pipe.words = null; }
    pipe.resize(innerWidth, h, fixed || density(innerWidth, innerHeight, devicePixelRatio || 1)); };
  if (LITE && !fixed) pipe.scale = LITE_STEPS[START]; // from the first frame: a full-size one could be more than a small phone can hold
  resize(); addEventListener('resize', resize);

  world.onProgress = f => { $('loadbar').style.transform = `scaleX(${f * 0.85})`; };
  const only = params.get('only')?.split(',');
  await Promise.all(Object.entries(STAGES).filter(([name]) => !only || only.includes(name)).map(async ([, load]) => (await load()).build(ctx)));
  await Promise.all(world.pending);
  for (const f of ctx.ready) await f();

  function applyMood(L) {
    const m = mood(L), k = pipe.look;
    U.uKeyDir.value.set(...m.key); U.uKeyCol.value.set(...m.keyCol); U.uAmbUp.value.set(...m.up); U.uAmbDn.value.set(...m.dn);
    Object.assign(k, { exposure: m.exposure, bloom: m.bloom, contrast: m.contrast, sat: m.sat, dof: m.dof, vignette: m.vignette, lift: m.lift }); k.tint.set(...m.tint);
    return m;
  }
  // Focus rides on the subject, then racks to the next one late in the move
  function focus(pose) {
    const S = J.stops; let i = 0; while (i < S.length - 1 && S[i + 1].t <= pose.t) i++;
    const z = s => { const p = J.project(J.toFrame(J.place(s.id, pose.L), pose)); return p.behind ? CAM_DIST : Math.min(CAM_DIST * 3, Math.max(CAM_DIST * 0.4, CAM_DIST / p.k)); };
    if (i === S.length - 1) return z(S[i]); const u = smooth(0.55, 0.92, (pose.t - S[i].t) / (S[i + 1].t - S[i].t)); return 1 / ((1 - u) / z(S[i]) + u / z(S[i + 1]));
  }
  function draw(dt, target) {
    const pose = J.pose(film.t, film.yaw, film.pitch);
    ctx.mood = applyMood(pose.L); pipe.look.focus = focus(pose); ctx.pose = pose; U.uTime.value = film.clock % 3600;
    pipe.setPose(pose); world.frame(pose, film.clock, dt); ctx.onFrame.forEach(f => f(pose, dt));
    pipe.render(target);
    return pose;
  }
  const frame = dt => { const pose = draw(dt); ui.shade(pipe.glare(ui.still), ctx.mood, dt); ui.frame(pose, innerWidth, innerHeight, Math.min(devicePixelRatio || 1, 2), ctx.mood); };

  if (LITE) for (const s of Object.values(pipe.scenes)) s.traverse(o => { // once the GPU has the geometry, the page need not keep a copy
    if (o.geometry && !o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); // sorting needs it, and could not work it out later
    for (const a of o.geometry ? [...Object.values(o.geometry.attributes), o.geometry.index] : []) { const b = a?.data ?? a; if (b && b.usage === THREE.StaticDrawUsage) b.onUpload(function () { this.array = new this.array.constructor(0); }); } });

  // Compile every shader and upload every texture behind the title, so nothing hitches or pops later
  for (const s of Object.values(pipe.scenes)) { const vis = []; s.traverse(o => { vis.push([o, o.visible]); o.visible = true; }); await pipe.renderer.compileAsync(s, pipe.camera); vis.forEach(([o, v]) => { o.visible = v; }); }
  if (!params.has('fast')) for (let i = 0; i < J.stops.length; i++) {
    film.t = J.stops[i].t; draw(0); $('loadbar').style.transform = `scaleX(${0.85 + 0.15 * i / J.stops.length})`;
    if (i % 6 === 0) await new Promise(r => setTimeout(r));
  }
  film.t = start; await document.fonts.ready;

  // ---- controls
  let idle; const wake = () => { body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => body.classList.add('idle'), 2600); };
  const setPlaying = p => { film.playing = p; body.classList.toggle('paused', !p); $('play').setAttribute('aria-label', p ? 'Pause' : 'Play'); };
  const toggle = () => { if (!film.playing && film.t > J.duration - 0.5) film.goal = 0; setPlaying(!film.playing); };
  const go = d => { const t = film.goal ?? film.t, S = J.stops;
    const s = d > 0 ? S.find(s => s.t > t + 0.35) : S.findLast(s => s.t < t - 0.8); film.goal = s ? s.t : d > 0 ? J.duration : 0; };
  $('play').onclick = toggle; $('prev').onclick = () => go(-1); $('next').onclick = () => go(1);
  addEventListener('keydown', e => {
    if ($('credits').open || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space') { if (e.target.closest?.('button')) return; toggle(); }
    else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'Home') film.goal = 0; else if (e.key === 'End') film.goal = J.duration; else return;
    e.preventDefault(); wake();
  });
  addEventListener('wheel', e => { if ($('credits').open) return; e.preventDefault(); film.goal = null;
    film.vel += Math.max(-120, Math.min(120, e.deltaMode ? e.deltaY * 30 : e.deltaY)) * 0.055; wake(); }, { passive: false });
  addEventListener('pointermove', wake); addEventListener('pointerdown', wake);
  const track = $('track'), at = e => { const r = track.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * J.duration; };
  const tip = e => { const t = at(e); $('tip').style.left = `${t / J.duration * 100}%`; $('tip').textContent = ui.data[J.stops[ui.subject(t)].id].name; return t; };
  let dragging = false;
  track.addEventListener('pointerdown', e => { track.setPointerCapture(e.pointerId); dragging = true; track.classList.add('drag'); film.goal = tip(e); });
  track.addEventListener('pointermove', e => { const t = tip(e); if (dragging) film.goal = t; });
  for (const n of ['pointerup', 'pointercancel']) track.addEventListener(n, () => { dragging = false; track.classList.remove('drag'); });
  const view = $('view'); let last;
  if (LITE) { touch({ view, film, J, toggle }); stayAwake(film); } else {
  view.addEventListener('pointerdown', e => { view.setPointerCapture(e.pointerId); film.look = true; last = [e.clientX, e.clientY]; });
  view.addEventListener('pointermove', e => { if (!film.look) return; film.yaw -= (e.clientX - last[0]) * 0.16; film.pitch = Math.max(-70, Math.min(70, film.pitch - (e.clientY - last[1]) * 0.12)); last = [e.clientX, e.clientY]; });
  for (const n of ['pointerup', 'pointercancel']) view.addEventListener(n, () => { film.look = false; });
  }
  $('credits-open').onclick = async () => { const { creditsHTML } = await import('./credits.js'); document.querySelector('#credits .scroll').innerHTML = creditsHTML(OBJECTS); $('credits').showModal(); setPlaying(false); };

  function step(dt) {
    film.clock += dt;
    if (film.goal !== null) {
      const d = film.goal - film.t; film.t += d * (1 - Math.exp(-dt * (dragging || film.held ? 14 : 3.4)));
      if (Math.abs(d) < 0.03 && !dragging && !film.held) film.goal = null;
    } else {
      film.vel *= Math.exp(-dt * 5); if (Math.abs(film.vel) < 0.02) film.vel = 0;
      film.t += film.vel * dt + (film.playing && !film.vel ? dt : 0);
    }
    film.t = Math.min(J.duration, Math.max(0, film.t));
    if (film.playing && !film.look) { const k = Math.exp(-dt * 1.4); film.yaw *= k; film.pitch *= k; }
  }
  let then = performance.now(); const size = s => { pipe.scale = s; resize(); }, gov = fixed ? null : LITE ? new FrameGovernor(size) : new Governor(pipe.renderer, size);
  const loop = now => { const dt = Math.min(0.1, (now - then) / 1000); then = now; step(dt); gov?.begin(); frame(dt); gov?.end(dt); requestAnimationFrame(loop); };
  window.journey = { J, gov, film, pipe, world, ui, ctx, THREE, setPlaying,
    /** For tests: hold the clock and draw film time t exactly. */
    still(t, clock = t) { film.t = t; film.goal = null; film.vel = 0; film.clock = clock; frame(1 / 60); } };
  ui.still = params.has('still'); setPlaying(film.playing && !ui.still); wake();
  body.classList.remove('loading');
  if (!params.has('still')) requestAnimationFrame(t => { then = t; loop(t); });
  window.journeyReady = true;
}
const fatal = text => { const f = $('fatal'); f.hidden = false; f.textContent = text; };
document.documentElement.classList.toggle('lite', LITE);
boot().catch(e => { console.error(e); fatal('This film needs WebGL 2 and its asset files. ' + e.message); });
