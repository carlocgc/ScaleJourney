// Keeps slower graphics cards smooth: when a frame costs more than its share, draw fewer pixels.
export const STEPS = [1, 0.86, 0.74, 0.63, 0.54], BUDGET = 13.5, HEADROOM = 10; // milliseconds of a 16.7 ms frame

/** Which step to use next, given the average cost of a frame at the present one. Pure, so it can be tested. */
export function choose(step, ms) {
  if (ms > BUDGET && step < STEPS.length - 1) return step + 1;
  if (step > 0 && ms * (STEPS[step - 1] / STEPS[step]) ** 2 < HEADROOM) return step - 1;
  return step;
}

export class Governor {
  constructor(renderer, apply) {
    this.gl = renderer.getContext(); this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.apply = apply; this.step = 0; this.sum = 0; this.n = 0; this.calm = 0; this.query = null; this.open = false;
  }
  begin() { if (!this.ext || this.query) return; this.query = this.gl.createQuery(); this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.query); this.open = true; }
  end(dt) {
    const { gl, ext } = this;
    if (!ext) return this.add(dt * 1000 > 19 ? dt * 1000 : BUDGET - 1); // no timer: late frames can only lower the resolution, never raise it
    if (this.open) { gl.endQuery(ext.TIME_ELAPSED_EXT); this.open = false; return; }
    if (!this.query || !gl.getQueryParameter(this.query, gl.QUERY_RESULT_AVAILABLE)) return;
    const ok = !gl.getParameter(ext.GPU_DISJOINT_EXT), ms = gl.getQueryParameter(this.query, gl.QUERY_RESULT) / 1e6;
    gl.deleteQuery(this.query); this.query = null; if (ok) this.add(ms);
  }
  add(ms) {
    this.sum += ms; if (++this.n < 8) return;
    this.ms = this.sum / this.n; const next = choose(this.step, this.ms); this.sum = this.n = 0;
    if (next < this.step && ++this.calm < 12) return; // drop at once, recover slowly, so it never flickers between two sizes
    this.calm = 0; if (next !== this.step) { this.step = next; this.apply(STEPS[next]); }
  }
}

// ---- phones: few have a trustworthy GPU timer, so judge by how often frames arrive, and climb as well as drop
export const LITE_STEPS = [1, 0.86, 0.74, 0.63, 0.54, 0.46, 0.4], START = 3;

/**
 * One decision from the average time between frames. `s`: { step, good, tried, wall, until }. Pure, so it can be tested.
 * Above 36 ms: draw less. Near 60 fps for a while: try more. If that loses the 60, go back and leave it alone for a time.
 */
export function pace(s, ms, now) {
  const n = { ...s, good: 0, tried: false }, bar = () => { n.wall = s.step; n.until = now + 40; n.step = Math.min(s.step + 1, LITE_STEPS.length - 1); };
  if (ms > 36 || (s.tried && ms > 22)) bar();
  else if (ms < 19 && s.step > 0 && !(s.step - 1 <= s.wall && now < s.until)) { n.good = s.good + 1; if (n.good >= 5) { n.step = s.step - 1; n.good = 0; n.tried = true; } }
  return n;
}

export class FrameGovernor {
  constructor(apply) { this.apply = apply; this.state = { step: START, good: 0, tried: false, wall: -1, until: 0 }; this.sum = 0; this.n = -8; this.clock = 0; }
  get step() { return this.state.step; }
  begin() {}
  end(dt) {
    this.clock += dt; if (++this.n <= 0) return; // let a change of size settle before judging it
    this.sum += dt * 1000; if (this.n < 24) return;
    this.ms = this.sum / this.n; const old = this.step; this.state = pace(this.state, this.ms, this.clock); this.sum = this.n = 0;
    if (this.step !== old) { this.n = -8; this.apply(LITE_STEPS[this.step]); }
  }
}
