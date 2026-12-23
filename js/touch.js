// Fingers instead of a mouse and keys: tap to pause, swipe up or down to travel, sideways to look around, pinch to zoom.
const PER_PX = 0.028; // seconds of film per pixel of swipe

export function touch({ view, film, J, toggle }) {
  const on = new Map(); let mode = null, x0 = 0, y0 = 0, at = 0, t0 = 0, gap = 1, L0 = 0, last = 0, speed = 0, when = 0;
  const spread = () => { const [a, b] = [...on.values()]; return Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])); };
  const clamp = t => Math.min(J.duration, Math.max(0, t));
  view.addEventListener('pointerdown', e => {
    view.setPointerCapture(e.pointerId); on.set(e.pointerId, [e.clientX, e.clientY]); film.vel = 0;
    if (on.size === 1) { mode = 'tap'; x0 = last = e.clientX; y0 = e.clientY; at = when = e.timeStamp; speed = 0; }
    else if (on.size === 2) { mode = 'pinch'; film.look = false; gap = spread(); L0 = J.pose(film.t).L; film.held = true; }
  });
  view.addEventListener('pointermove', e => {
    if (!on.has(e.pointerId)) return; on.set(e.pointerId, [e.clientX, e.clientY]);
    const dx = e.clientX - x0, dy = e.clientY - y0;
    if (mode === 'tap' && Math.hypot(dx, dy) > 10) { mode = Math.abs(dx) > Math.abs(dy) ? 'look' : 'travel'; film.look = mode === 'look'; film.held = mode === 'travel'; t0 = film.t; y0 = e.clientY; last = e.clientX; }
    if (mode === 'pinch' && on.size === 2) film.goal = clamp(J.time.LToT(L0 - Math.log10(spread() / gap))); // the picture follows the fingers exactly
    else if (mode === 'travel') { const goal = clamp(t0 + (y0 - e.clientY) * PER_PX), dt = (e.timeStamp - when) / 1000; if (dt > 0) speed = 0.6 * speed + 0.4 * (goal - (film.goal ?? film.t)) / dt; when = e.timeStamp; film.goal = goal; }
    else if (mode === 'look') { film.yaw -= (e.clientX - last) * 0.3; last = e.clientX; }
  });
  const up = e => {
    if (!on.delete(e.pointerId)) return;
    if (mode === 'tap' && e.type === 'pointerup' && e.timeStamp - at < 400) toggle();
    if (mode === 'travel' && e.timeStamp - when < 80) film.goal = clamp(film.goal + Math.max(-12, Math.min(12, speed * 0.35))); // a flick carries on
    if (on.size === 0) { mode = null; film.look = film.held = false; } else mode = 'done';
  };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
}

/** Keep the screen lit while the film plays: nobody touches a phone for six minutes. */
export function stayAwake(film) {
  let lock = null, asking = false;
  setInterval(async () => {
    const want = film.playing && document.visibilityState === 'visible';
    if (!want) { lock?.release(); lock = null; return; }
    if (lock && !lock.released || asking || !navigator.wakeLock) return;
    asking = true; try { lock = await navigator.wakeLock.request('screen'); } catch { /* low battery: the system decides */ } asking = false;
  }, 2000);
}

/** Phones take the GPU away from pages in the background. Come back to the same moment, but never in an endless loop. */
export function survive(canvas, film, fail) {
  const KEY = 'scale-return', was = JSON.parse(sessionStorage.getItem(KEY) ?? 'null'), born = Date.now();
  canvas.addEventListener('webglcontextlost', () => {
    const n = Date.now() - born < 60000 ? (was?.n ?? 0) + 1 : 0; if (n > 2) return fail();
    sessionStorage.setItem(KEY, JSON.stringify({ t: film.t, n, fresh: true }));
    const back = () => { if (document.visibilityState === 'visible') location.reload(); }; back(); document.addEventListener('visibilitychange', back);
  });
  if (!was?.fresh) return 0; sessionStorage.setItem(KEY, JSON.stringify({ ...was, fresh: false })); return was.t;
}
