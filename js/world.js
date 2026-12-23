// Puts actors on stage: each frame, only what is near the current scale is placed and drawn.
import * as THREE from '../vendor/three.module.js';
import { LITE, pick, asset, lift } from './quality.js';

export class World {
  constructor(journey, pipe) {
    this.J = journey; this.pipe = pipe; this.actors = []; this.maxAniso = Math.min(pipe.renderer.capabilities.getMaxAnisotropy(), pick(16, 4));
    this.loader = new THREE.TextureLoader(); this.pending = []; this.done = 0; this.onProgress = () => {};
  }
  track(p) { this.pending.push(p); p.then(() => this.onProgress(++this.done / this.pending.length)); return p; }
  tex(url, { srgb = true, repeat = false, flipY = true, mip = true, aniso = true } = {}) {
    const t = new THREE.Texture();
    t.flipY = flipY; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.generateMipmaps = mip;
    t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; if (aniso) t.anisotropy = this.maxAniso;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    this.track(new THREE.ImageBitmapLoader().setOptions({ imageOrientation: flipY ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
      .loadAsync(asset(url)).then(b => { t.image = b; t.flipY = false; t.needsUpdate = true; if (LITE) t.onUpdate = () => { b.close(); t.onUpdate = null; }; }));
    return t;
  }
  bin(url) { return this.track(fetch(asset(url)).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return url.endsWith('.gz') ? new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : r.arrayBuffer(); })); }
  json(url) { return this.track(fetch(asset(url)).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.json(); })); }

  /**
   * id: data entry supplying size and position (override with `size`, `pos(L)`).
   * unit: metres per local unit of `node` (default: the object's size, so geometry is 1 unit across).
   * min, max: on-screen size / view width between which it is drawn. radius: bounding radius / size.
   */
  add(id, node, { unit, size, pos, scene = 'main', min = 0.0004, max = 1e9, radius = 0.9, update } = {}) {
    size ??= this.J.byId[id].size;
    const a = { id, node, size, unit: unit ?? size, pos: pos ?? (L => this.J.place(id, L)), min, max, radius, update, frac: 0, far: this.J.byId[id].kind === 'visitor' };
    node.visible = false; node.traverse(o => { o.frustumCulled = false; });
    this.pipe.scenes[scene].add(node); this.actors.push(a); return a;
  }
  frame(pose, time, dt) {
    for (const a of this.actors) {
      const frac = a.size / pose.W; a.frac = frac;
      if (frac < a.min || frac > a.max) { a.node.visible = false; continue; }
      const f = this.J.toFrame(a.pos(pose.L), pose), p = this.J.project(f), r = a.radius * frac;
      if (!p.behind && (Math.abs(p.x) - r * p.k > 0.55 || Math.abs(p.y) - r * p.k > 0.55 / U_ASPECT())) { a.node.visible = false; continue; }
      const B = pose.B, n = a.node;
      n.position.set(B[0][0] * f[0] + B[1][0] * f[1] + B[2][0] * f[2], B[0][1] * f[0] + B[1][1] * f[1] + B[2][1] * f[2], B[0][2] * f[0] + B[1][2] * f[1] + B[2][2] * f[2]);
      n.scale.setScalar(a.unit / pose.W); n.visible = true; n.userData.noCast = a.far && frac > 2.2; // what is still arriving must not shade what is here
      a.update?.({ frac, pose, L: pose.L, t: pose.t, W: pose.W, time, dt, f, p, node: n });
    }
  }
}
const U_ASPECT = () => innerWidth / (innerHeight + 2 * lift(innerWidth, innerHeight));
