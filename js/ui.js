// Everything set in type: the object card, the live scale, markers, decade rings, the timeline.
import { num, sci, inUnit, natural, mass, sup, niceBar } from './format.js';
import { lift } from './quality.js';

const $ = id => document.getElementById(id);
const TAGS = { measured: 'Measured', estimated: 'Estimated', 'upper limit': 'Upper limit', disputed: 'Disputed' };
const LOOKS = { real: '', visualisation: 'Visualisation: nothing this small has a visible colour', illustrative: 'Illustrative appearance', enhanced: 'Colours enhanced beyond what an eye would see' };

const DIRS = [[1, -1], [1, 1], [-1, -1], [-1, 1]];

export function comparison(o, byId) {
  if (!o.cmp) return '';
  const [id, sentence] = o.cmp;
  return sentence.replace('{n}', num(o.size / byId[id].size, 3));
}
const rangeText = ([a, b]) => { const x = natural(a, 3), y = natural(b, 3), i = x.indexOf(' '), j = y.indexOf(' '); return `Sources range ${x.slice(i) === y.slice(j) ? x.slice(0, i) : x} to ${y}`; };
export function cardHTML(o, byId) {
  const figs = [...(o.mass ? [[o.massLabel ?? 'Mass', mass(o.mass)]] : []), ...(o.figs ?? [])];
  const range = o.range && !o.hideRange && rangeText(o.range);
  const notes = [LOOKS[o.look], o.note, o.kind === 'visitor' && 'Shown side by side for comparison'].filter(Boolean);
  return `<h2 class="${o.name.length > 20 ? 'long' : ''}">${o.name}</h2>
    <p class="size"><span class="nb">${o.sizeText ?? inUnit(o.size, o.unit, o.sig ?? 3)}</span> <small>${sci(o.size, 3)} m ${o.dim}</small></p>
    ${range ? `<p class="range">${range}</p>` : ''}
    <dl class="figs">${figs.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <p class="fact">${o.fact.replace('{atom}', () => natural(o.size * byId.carbon.size / byId.c12nucleus.size, 2))}</p>${o.cmp ? `<p class="cmp">${comparison(o, byId)}</p>` : ''}
    <p class="tags"><b class="${o.tag.split(' ')[0]}">${TAGS[o.tag]}</b>${notes.map(n => `<span>${n}</span>`).join('')}</p>`.replaceAll('light-years', '<span class="nb">light-years</span>');
}

/** When something this size falls to one pixel, 1920 across. Never, for what is still visible as the film ends. */
export function speckTime(J, size) { const L = Math.log10(size * 1920 * 0.8); return L < J.pose(J.duration).L ? J.time.LToT(L) : Infinity; }

export class UI {
  constructor(J, objects) {
    this.J = J; this.data = Object.fromEntries(objects.map(o => [o.id, o])); this.slot = 0; this.current = null;
    this.cards = [...document.querySelectorAll('.card')]; this.ctx = $('overlay').getContext('2d');
    this.marks = {}; this.labels = [];                                  // actors push { pos | p, text, a } here each frame
    // When each object falls to one pixel at 1920 across, its marker takes over
    for (const s of J.stops) s.tSpeck = speckTime(J, s.size);
    this.drawTicks();
  }
  /** Which object the card describes: switches midway, in time, between neighbours. */
  subject(t) {
    const S = this.J.stops; let i = 0;
    while (i < S.length - 1 && t > S[i].t + (S[i + 1].t - S[i].t) * (S[i + 1].t - S[i].t > 9 ? 0.72 : 0.54)) i++;
    return i;
  }
  drawTicks() {
    const { J } = this, svg = $('ticks'); let d = '';
    for (const s of J.stops) d += `M${(s.t / J.duration * 1000).toFixed(2)} 13v4`;
    svg.setAttribute('viewBox', '0 0 1000 30'); svg.innerHTML = `<path d="${d}" stroke="currentColor" vector-effect="non-scaling-stroke" opacity=".55"/>`;
    $('track').setAttribute('aria-valuemax', Math.round(J.duration));
  }
  frame(pose, w, h, dpr, mood) {
    const { J } = this, i = this.subject(pose.t), s = J.stops[i];
    if (s.id !== this.current) {
      this.cards[this.slot].classList.remove('on'); this.slot ^= 1;
      const c = this.cards[this.slot]; c.innerHTML = cardHTML(this.data[s.id], this.data); void c.offsetWidth; c.classList.add('on'); this.current = s.id;
    }
    document.documentElement.style.setProperty('--accent', mood.accent);
    $('width').textContent = natural(pose.W, 3); $('power').innerHTML = `10${sup(pose.L.toFixed(1))} m`;
    const bar = niceBar(pose.W * 0.16); $('barline').style.width = `${bar / pose.W * w}px`; $('barlabel').textContent = natural(bar, 1);
    const u = pose.t / J.duration; $('fill').style.transform = `scaleX(${u})`; $('head').style.left = `${u * 100}%`;
    const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
    $('clock').textContent = `${mmss(pose.t)} / ${mmss(J.duration)}`;
    const tr = $('track'); tr.setAttribute('aria-valuenow', Math.round(pose.t)); tr.setAttribute('aria-valuetext', `${this.data[s.id].name}, view ${natural(pose.W, 2)} wide`);
    this.overlay(pose, w, h, dpr, mood);
  }
  /** The shadow behind the words deepens as the picture behind them brightens. */
  shade(glare, mood, dt) {
    this.scrims ??= [mood.scrim, mood.scrim]; const st = document.documentElement.style;
    glare.forEach((g, i) => { const to = mood.scrim + (0.86 - mood.scrim) * Math.min(1, Math.max(0, (g - 0.1) / 0.45)), v = this.scrims[i] += (to - this.scrims[i]) * (this.still ? 1 : 1 - Math.exp(-dt * 3)); st.setProperty(i ? '--scrim-r' : '--scrim-l', v.toFixed(3)); });
  }
  /** Screen areas that labels must keep clear of. Measured a few times a second: reading layout is slow. */
  blocks(now) {
    if (!this.rects || now - this.rectsAt > 250) { this.rectsAt = now; this.rects = [this.cards[this.slot], $('hud')].filter(Boolean).map(e => { const r = e.getBoundingClientRect(); return [r.left - 6, r.top - 4, r.right + 10, r.bottom + 6]; }); }
    return [...this.rects];
  }
  overlay(pose, w, h, dpr, mood) {
    const c = this.ctx, cv = c.canvas, { J } = this, em = parseFloat(getComputedStyle(document.body).fontSize);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, w, h);
    const mid = h / 2 - lift(w, h), X = p => [w * (0.5 + p.x), mid - p.y * w];
    const text = (s, x, y, a, size = 1, align = 'left', col = '244,239,228') => {
      c.font = `500 ${em * size}px "Alegreya Sans"`; c.textAlign = align; c.textBaseline = 'middle'; c.lineJoin = 'round';
      c.strokeStyle = `rgba(0,0,0,${0.4 * a})`; c.lineWidth = 3; c.strokeText(s, x, y); c.fillStyle = `rgba(${col},${a})`; c.fillText(s, x, y);
    };
    // Decade rings, centred on where we began: each is ten times the last
    if (mood.rings > 0.01) {
      const [ox, oy] = X(J.project(J.toFrame([0, 0, 0], pose)));
      for (let e = Math.floor(pose.L) - 3; e <= pose.L + 0.4; e++) {
        const d = 10 ** (e - pose.L), r = d * w / 2, a = mood.rings * Math.min(1, (d - 0.004) / 0.03) * Math.min(1, Math.max(0, (1.7 - d) / 0.9));
        if (a <= 0.004) continue;
        c.beginPath(); c.arc(ox, oy, r, 0, 7); c.strokeStyle = `rgba(244,239,228,${a * 0.5})`; c.lineWidth = 1; c.stroke();
        if (d > 0.03) { const k = Math.SQRT1_2 * r, lx = ox + k + 6, ly = oy - k - 6, s = Math.min(1, d * 8);
          const q = Math.min(1, a * s * 1.5); text('10', lx, ly, q, 0.95); const m = c.measureText('10').width; text(String(e).replace('-', '−'), lx + m + 1, ly - em * 0.42, q, 0.68); const n = c.measureText(String(e)).width; text(' m', lx + m + n + 2, ly, q, 0.95); }
      }
    }
    // Labels step aside for the card, the scale and each other
    const now = performance.now(), still = +!!this.still, boxes = this.blocks(now), hits = b => b[0] < 6 || b[1] < 6 || b[2] > w - 6 || b[3] > h - 6 || boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
    const width = (t, size) => { c.font = `500 ${em * size}px "Alegreya Sans"`; return c.measureText(t).width; };
    for (const l of this.labels) {
      const p = l.p ?? J.project(J.toFrame(l.pos, pose)); if (p.behind || Math.abs(p.x) > 0.52 || l.a <= 0.01) continue;
      const [x, y] = X(p), size = l.size ?? 0.95, tx = x + (l.dx ?? 9), ty = y + (l.dy ?? 0), w0 = width(l.text, size), left = l.align === 'center' ? tx - w0 / 2 : l.align === 'right' ? tx - w0 : tx, box = [left, ty - em * size * 0.7, left + w0, ty + em * size * 0.7];
      const m = this.marks[l.text] ??= { v: -1 }, clear = hits(box) ? 0 : 1; m.v = m.v < 0 || still ? clear : m.v + Math.max(-0.08, Math.min(0.08, clear - m.v)); if (m.v <= 0.01) continue;
      const a = l.a * m.v; if (clear) boxes.push(box);
      if (l.span) { const r = l.span * p.k * w / 2, yy = y; c.strokeStyle = `rgba(${l.col ?? '244,239,228'},${a * 0.8})`; c.lineWidth = 1; c.beginPath(); c.moveTo(x - r, yy - 5); c.lineTo(x - r, yy + 5); c.moveTo(x - r, yy); c.lineTo(x + r, yy); c.moveTo(x + r, yy - 5); c.lineTo(x + r, yy + 5); c.stroke(); }
      if (l.dot) { c.beginPath(); c.arc(x, y, l.dot, 0, 7); c.strokeStyle = `rgba(244,239,228,${a * 0.8})`; c.lineWidth = 1; c.stroke(); }
      text(l.text, tx, ty, a, size, l.align ?? 'left', l.col);
    }
    // Markers for what has shrunk below a pixel
    J.stops.forEach((s, i) => {
      const o = this.data[s.id], age = pose.t - s.tSpeck, a = Math.min(1, Math.max(0, (age + 1.2) / 1)) * Math.min(1, Math.max(0, (5 - age) / 1.4));
      if (a <= 0 || o.noMarker) return;
      const p = J.project(J.toFrame(J.place(s.id, pose.L), pose)); if (p.behind || Math.abs(p.x) > 0.5) return;
      const [x, y] = X(p), reach = em * (2.2 + (i % 3) * 1.5), fs = em * 1.02, tw = width(o.name, 1.02);
      const at = k => { const d = DIRS[k], lx = x + d[0] * reach, ly = y + d[1] * reach, tx = lx + d[0] * em * 0.9; return { d, lx, ly, tx, box: [d[0] > 0 ? tx : tx - tw, ly - fs * 0.7, d[0] > 0 ? tx + tw : tx, ly + fs * 0.7] }; };
      const m = this.marks[s.id] ??= { k: i % 4, t: -1e9 }; let g = at(m.k);
      if (hits(g.box)) { const k = [0, 1, 2, 3].find(k => !hits(at(k).box)); if (k === undefined) return; m.k = k; m.t = now; g = at(k); }
      const v = a * Math.min(1, (now - m.t) / 400 + still); boxes.push(g.box); const { d: dir, lx, ly } = g;
      c.beginPath(); c.arc(x, y, 3.2, 0, 7); c.moveTo(x + dir[0] * 2.6, y + dir[1] * 2.6); c.lineTo(lx, ly); c.lineTo(lx + dir[0] * em * 0.6, ly);
      c.strokeStyle = `rgba(0,0,0,${v * 0.5})`; c.lineWidth = 3; c.stroke(); c.strokeStyle = `rgba(244,239,228,${v * 0.85})`; c.lineWidth = 1; c.stroke();
      text(o.name, g.tx, ly, v, 1.02, dir[0] > 0 ? 'left' : 'right');
    });
    this.labels.length = 0;
  }
}
