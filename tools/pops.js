// Runs in the page: steps through the film and reports where any part of the picture changes far more than it does just before and after.
// node tools/shoot.mjs --run tools/pops.js --w 960 --h 540
(async () => {
  const j = window.journey, c = document.createElement('canvas'), W = 160, H = 90, B = 10; c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }), view = document.getElementById('view'), cols = W / B, rows = H / B;
  const grab = t => { j.still(t, t); g.drawImage(view, 0, 0, W, H); return g.getImageData(0, 0, W, H).data; };
  const step = 1 / 15, times = [], blocks = []; let last = grab(0), n = 0;
  for (let t = step; t < j.J.duration; t += step) {
    const now = grab(t), d = new Float32Array(cols * rows);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; d[Math.floor(y / B) * cols + Math.floor(x / B)] += (Math.abs(now[i] - last[i]) + Math.abs(now[i + 1] - last[i + 1]) + Math.abs(now[i + 2] - last[i + 2])) / (3 * B * B); }
    times.push(t); blocks.push(d); last = now; if (++n % 60 === 0) await new Promise(r => setTimeout(r));
  }
  const pops = [];
  for (let i = 5; i < blocks.length - 5; i++) {
    let worst = 0, at = 0;
    for (let b = 0; b < cols * rows; b++) { const near = []; for (let k = -5; k <= 5; k++) if (k) near.push(blocks[i + k][b]); near.sort((x, y) => x - y); const over = blocks[i][b] - near[8] * 1.6; if (over > worst) { worst = over; at = b; } }
    if (worst > 6) pops.push([+times[i].toFixed(2), +worst.toFixed(1), `${at % cols},${Math.floor(at / cols)}`, +j.J.pose(times[i]).L.toFixed(3)]);
  }
  return { frames: blocks.length, columns: 'time, excess change, block x,y of 16x9, log10 view width', pops };
})()
