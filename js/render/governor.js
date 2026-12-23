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
