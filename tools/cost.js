// Runs in the page: for the slowest stops, hides one actor at a time and reports what each costs in milliseconds.
// node tools/shoot.mjs --run tools/cost.js --w 1920 --h 1080 --q ""
(async () => {
  const j = window.journey, g = j.pipe.renderer.getContext(), p = new Uint8Array(4), S = j.J.stops, N = 10;
  const sync = () => g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, p);
  const time = t => { for (let k = 0; k < 2; k++) j.still(t); sync(); const a = performance.now(); for (let k = 0; k < N; k++) j.still(t); sync(); return (performance.now() - a) / N; };
  const at = S.flatMap((s, i) => [[s.id, s.t], ...(S[i + 1] ? [[s.id + ' > ' + S[i + 1].id, (s.t + S[i + 1].t) / 2]] : [])]).map(([n, t]) => [n, t, time(t)]).sort((a, b) => b[2] - a[2]).slice(0, 22);
  const out = [];
  for (const [n, t] of at) {
    const all = time(t), rows = [], seen = j.world.actors.filter(a => a.node.visible);
    for (const a of seen) { const par = a.node.parent; par.remove(a.node); rows.push([a.id, +(all - time(t)).toFixed(1)]); par.add(a.node); }
    out.push([n, +all.toFixed(1), rows.filter(r => r[1] > 0.6).sort((x, y) => y[1] - x[1]).map(r => r.join(' ')).join(', ')]); await new Promise(r => setTimeout(r));
  }
  return out;
})()
