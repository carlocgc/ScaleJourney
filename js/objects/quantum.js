// Quark to atom. Nothing here has a colour, so colour is a label; shapes and densities are the physics.
import * as THREE from '../../vendor/three.module.js';
import { material, U, Pass } from '../render/pipeline.js';
import { VERT_SCREEN } from '../render/glsl.js';
import { RAY, B } from './back.js';
import { smooth, CAM_DIST } from '../engine.js';
import * as A from '../astro.js';
import { LITE, pick } from '../quality.js';

const V = (...a) => new THREE.Vector3(...a), fm = 1e-15, pm = 1e-12;
export const rng = seed => () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const ADD = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false };
const OVER = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, depthWrite: false, depthTest: false };

/** A camera-facing quad, `r` local units in radius. vQ runs -1..1. */
export const BILL = /* glsl */`varying vec2 vQ; varying vec3 vC; varying float vS; uniform float uR;
void main(){ vec4 c=modelMatrix*vec4(0,0,0,1); float s=length(modelMatrix[0].xyz); vC=c.xyz; vS=s; vec3 f=normalize(c.xyz-uCam),x=normalize(cross(f,vec3(.013,1.,.007))),y=cross(x,f); vQ=position.xy; vec4 w=vec4(c.xyz+(x*position.x+y*position.y)*s*uR,1.); gl_Position=projectionMatrix*viewMatrix*w; }`;
export const billboard = (frag, uniforms, opts = ADD, r = 1) => { const m = new THREE.Mesh(Pass.quad, material({ vert: BILL, frag, uniforms: { uR: { value: r }, ...uniforms }, ...opts })); m.frustumCulled = false; return m; };

/** A thin dashed circle at an object's stated size: honest edges for things that have none. */
export function sizeRing(world, id, { col = [0.72, 0.68, 1], size, pos, lo = 0.05, hi = 1.3, gain = 1, label } = {}) {
  const u = { uCol: { value: V(...col) }, uA: { value: 0 } };
  const m = billboard(`varying vec2 vQ; varying float vS; uniform vec3 uCol; uniform float uA; void main(){ float r=length(vQ)*1.05,a=atan(vQ.y,vQ.x),px=uPx/(vS*.5); float l=smoothstep(1.6*px,.3*px,abs(r-1.)); float d=smoothstep(.42,.5,abs(fract(a/6.28318*90.+uTime*.01)-.5)*-1.+1.); gl_FragColor=vec4(uCol*l*mix(.25,1.,d)*uA,1.); }`, u, ADD, 0.525);
  return world.add(id, m, { scene: 'glow', size, pos, min: lo * 0.6, max: hi * 1.6, radius: 0.55, update: s => { u.uA.value = gain * smooth(lo, lo * 2.4, s.frac) * (1 - smooth(hi * 0.75, hi * 1.4, s.frac)); label?.(s, u.uA.value); } });
}

// ---- electron density: hydrogen-like Slater orbitals with Clementi-Raimondi effective charges (J. Chem. Phys. 38, 2686, 1963)
export const Z_EFF = { H: [[1, 1, 1.0]], C: [[1, 2, 5.6727], [2, 2, 3.2166], [2, 2, 3.1358]], N: [[1, 2, 6.6651], [2, 2, 3.8474], [2, 3, 3.8340]], O: [[1, 2, 7.6579], [2, 2, 4.4916], [2, 4, 4.4532]], P: [[1, 2, 14.5578], [2, 8, 9.9], [3, 5, 4.9]] };
const A0 = 52.9177; // pm
const density = (el, r) => Z_EFF[el].reduce((s, [n, occ, z]) => { const a = z / n / A0, fact = n === 1 ? 2 : n === 2 ? 24 : 720, N2 = (2 * a) ** (2 * n + 1) / fact; return s + occ * N2 * r ** (2 * n - 2) * Math.exp(-2 * a * r) / (4 * Math.PI); }, 0); // electrons per pm^3, spherically averaged
const ELS = ['H', 'C', 'N', 'O', 'P'], RT = 330; // pm, radius of the table
let table;
export function columnTable() { // log10 of the column density along a line of sight that misses the nucleus by b
  if (table) return table; const W = 256, d = new Float32Array(W * ELS.length * 4);
  ELS.forEach((el, k) => { for (let i = 0; i < W; i++) { const b = ((i + 0.5) / W) ** 2 * RT; let s = 0; for (let j = 0; j < 400; j++) { const u = (j + 0.5) / 400, z = u * u * RT * 1.5, dz = 2 * u / 400 * RT * 1.5; s += 2 * density(el, Math.hypot(b, z)) * dz; } const o = (k * W + i) * 4; d[o] = Math.log10(Math.max(s, 1e-12)); d[o + 1] = Math.log10(Math.max(density(el, b), 1e-14)); } });
  table = new THREE.DataTexture(LITE ? Uint16Array.from(d, THREE.DataUtils.toHalfFloat) : d, W, ELS.length, THREE.RGBAFormat, pick(THREE.FloatType, THREE.HalfFloatType)); // phones cannot smooth 32-bit textures
  table.minFilter = table.magFilter = THREE.LinearFilter; table.needsUpdate = true; return table;
}
export const CLOUD = /* glsl */`uniform sampler2D tCol; float column(float b,float el){ float u=sqrt(sat(b/330.)); return pow(10.,texture(tCol,vec2(u,(el+.5)/5.)).r); } // electrons per square pm
vec3 cloudCol(float s,vec3 tint){ float k=log(1.+s*2.2e4)*.17; return tint*(k*k*1.1+k*.10)+vec3(1.,.95,.9)*pow(k,5.)*1.1; }`;
/** Points drawn from the density itself: each is one place the electron could be found. */
function sampleCloud(el, n, seed, shape) {
  const R = rng(seed), cdf = [0]; for (let i = 1; i < 800; i++) { const r = (i - 0.5) / 800 * RT; cdf.push(cdf[i - 1] + density(el, r) * r * r); }
  const out = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const u = R() * cdf[799]; let a = 0, b = 799; while (b - a > 1) { const m = a + b >> 1; if (cdf[m] < u) a = m; else b = m; } const r = (a + R()) / 800 * RT, z = R() * 2 - 1, p = R() * 6.2832, s = Math.sqrt(1 - z * z); out.set([s * Math.cos(p) * r, s * Math.sin(p) * r, z * r, R()], i * 4); if (shape && !shape(out, i * 4, R)) i--; } return out;
}
export function cloudPoints(el, n, seed, shape) {
  const g = new THREE.InstancedBufferGeometry(); g.index = Pass.quad.index; g.setAttribute('position', Pass.quad.attributes.position); g.setAttribute('iP', new THREE.InstancedBufferAttribute(sampleCloud(el, n, seed, shape), 4)); g.instanceCount = n; return g;
}
export const POINTS = /* glsl */`attribute vec4 iP; varying vec2 vQ; varying float vI; uniform float uSize,uGain;
void main(){ vec4 c=modelMatrix*vec4(iP.xyz,1.); float ph=fract(iP.w*7.+uTime*(.05+.06*iP.w)); vI=uGain*smoothstep(0.,.15,ph)*smoothstep(1.,.5,ph)*(.4+.9*fract(iP.w*91.)); vQ=position.xy*2.5; vec4 k=projectionMatrix*viewMatrix*c; float r=max(uSize*(.6+.8*fract(iP.w*37.)),1.1*uPx); gl_Position=k+vec4(position.xy*2.5*r*2.*vec2(1.,uAspect)*k.w,0.,0.); }`;

export async function build(ctx) {
  const { world, pipe, J, ui } = ctx, R = rng(7);
  // ---- the gluon field, seen from inside a proton: structure at every scale you care to look at
  const field = new THREE.Mesh(Pass.quad, material({
    vert: VERT_SCREEN, lib: RAY, ...OVER, uniforms: { ...B, uA: { value: 1 }, uOct: { value: 0 }, uOct0: { value: 0 }, uQ: { value: V() } },
    frag: /* glsl */`varying vec2 vUv; uniform float uA,uOct,uOct0; uniform vec3 uQ;
    vec2 zoomNoise(vec3 p){ float n=0.,m=0.,w=0.; for(float i=-1.;i<4.;i++){ float o=uOct+i,id=i-uOct0,s=exp2(o)*.22,k=sin(PI*sat((o+1.)/5.)); vec3 h=hash31(mod(id,97.)+.5); vec4 t=tn(p*s+h+uTime*.012*(h-.5)*2.); n+=k*ridge(t.r); m+=k*t.b; w+=k; } return vec2(n,m)/w; }
    void main(){ vec3 rd=ray(vUv); vec4 o=vec4(0); float j=ignT(gl_FragCoord.xy); const float N=${pick(34, 24)}.; float t0=${(CAM_DIST - 0.75).toFixed(3)},dt=1.5/N;
      for(float i=0.;i<N;i++){ vec3 p=uCam+rd*(t0+(i+j)*dt); vec3 q=p-uQ; float r=length(q); vec2 n=zoomNoise(p); float fil=smoothstep(.74,.97,n.x),lump=smoothstep(.52,.74,n.y);
        vec3 dir=q/max(r,1e-3); float ray0=tn(dir*.55+vec3(0,0,uTime*.01)).r,str=smoothstep(.52,.80,ridge(ray0))*exp(-r*2.2)*.9; // field lines run out of the charge
        float d=(fil*fil*1.1+lump*.16)*smoothstep(.75,.2,abs(t0+(i+j)*dt-${CAM_DIST.toFixed(3)}))+str*1.4; vec3 col=mix(vec3(.30,.16,.95),vec3(.10,.62,1.),smoothstep(.35,.75,n.y)); col=mix(col,vec3(1.,.36,.62),smoothstep(.60,.80,n.y)*.8)+str*vec3(.75,.55,1.);
        float a=1.-exp(-d*dt*3.4); o.rgb+=(1.-o.a)*a*col*(.10+1.1*fil*fil*fil); o.a+=(1.-o.a)*a*.55; }
      gl_FragColor=o*uA; }`,
  })); field.frustumCulled = false; pipe.scenes.vol.add(field);
  // virtual quark pairs: bright for an instant, gone the next
  const NP = 220, pg = new THREE.InstancedBufferGeometry(), pd = new Float32Array(NP * 4); for (let i = 0; i < NP * 4; i++) pd[i] = R(); pg.index = Pass.quad.index; pg.setAttribute('position', Pass.quad.attributes.position); pg.setAttribute('iP', new THREE.InstancedBufferAttribute(pd, 4)); pg.instanceCount = NP;
  const pairs = new THREE.Mesh(pg, material({ ...ADD, uniforms: { uA: { value: 1 }, uOct: field.material.uniforms.uOct }, vert: /* glsl */`attribute vec4 iP; varying vec2 vQ; varying vec4 vC; uniform float uA,uOct; void main(){ float T=.9+1.6*iP.w,k=floor(uTime/T+iP.x*9.),u=fract(uTime/T+iP.x*9.); vec3 h=hash31(k*1.7+iP.y*131.)-.5; h*=vec3(1.5,.95,1.1)*pow(length(h)*1.2,.4); float sg=iP.z<.5?-1.:1.; vec3 ax=normalize(hash31(k*3.1+iP.y*77.)-.5); h+=ax*sg*.02*sin(PI*u); float I=pow(sin(PI*u),3.); vC=vec4(mix(vec3(.45,.7,1.),vec3(1.,.5,.7),step(.5,iP.z)),I*uA); vec4 c=projectionMatrix*viewMatrix*vec4(h,1.); vQ=position.xy; gl_Position=c+vec4(position.xy*(.006+.016*iP.w*iP.w)*vec2(1.,uAspect)*2.*c.w,0,0); }`, frag: `varying vec2 vQ; varying vec4 vC; void main(){ float r=dot(vQ,vQ); gl_FragColor=vec4(vC.rgb*vC.a*(exp(-r*26.)*2.2+exp(-r*5.)*.16)*step(r,1.),1.); }` }));
  pairs.frustumCulled = false; pipe.scenes.glow.add(pairs);
  // the quark: a point, plus the circle it is known to be smaller than
  const qu = { uA: { value: 1 }, uK: { value: 1 } };
  const quark = billboard(/* glsl */`varying vec2 vQ; uniform float uA,uK; void main(){ float r=length(vQ),a=atan(vQ.y,vQ.x); float core=exp(-r*r*9000.*uK)*30.+exp(-r*42.)*2.4+exp(-r*9.)*.22; float sp=pow(tn(vec3(cos(a)*.35,sin(a)*.35,uTime*.02)).r,3.)*exp(-r*7.)*1.1; gl_FragColor=vec4((vec3(1.,.42,.40)*core+vec3(1.,.7,.62)*exp(-r*r*5200.)*22.+vec3(.8,.5,1.)*sp)*uA*smoothstep(1.,.6,r),1.); }`, qu);
  world.add('quark', quark, { scene: 'glow', unit: 1, min: 1e-9, max: 9, update: s => { const k = smooth(-14.2, -16.6, s.L); quark.scale.setScalar(0.16 + 0.34 * k); qu.uA.value = (0.25 + 0.75 * k) * (1 - smooth(-14.5, -13.4, s.L)); quark.visible = s.L < -13.4; } });
  sizeRing(world, 'quark', { col: [1, 0.86, 0.8], lo: 0.02, hi: 1.1, gain: 1.1, label: (s, a) => ui.labels.push({ p: s.p, dx: 0, dy: -s.frac * s.p.k * innerWidth / 2 - 14, text: 'measured upper limit: smaller than this circle', a: a * 0.75, align: 'center', size: 0.95, col: '255,225,215' }) });

  // ---- nucleons: fuzzy, translucent, three quark points in a restless field
  const place = (n, seed, dmin, rms, first) => { // pack n centres with soft repulsion around 0
    const Q = rng(seed), P = []; if (first) P.push(first); while (P.length < n) P.push([0, 1, 2].map(() => (Q() + Q() + Q() - 1.5) * rms * 1.4));
    for (let it = 0; it < 400; it++) for (let i = 0; i < n; i++) { if (first && !i) continue; const f = P[i].map(v => -v * 0.012); for (let j = 0; j < n; j++) if (j !== i) { const d = [0, 1, 2].map(k => P[i][k] - P[j][k]), l = Math.hypot(...d) || 1e-6; if (l < dmin) for (let k = 0; k < 3; k++) f[k] += d[k] / l * (dmin - l) * 0.35; } for (let k = 0; k < 3; k++) P[i][k] += f[k]; }
    const s = first ? 1 : rms / Math.sqrt(P.reduce((a, p) => a + p[0] ** 2 + p[1] ** 2 + p[2] ** 2, 0) / n); return P.map(p => p.map(v => v * s)); };
  const nucleon = /* glsl */`varying vec3 vC,vW; varying float vS; varying vec4 vK; uniform float uA,uSteps,uBig; 
    void main(){ vec3 rd=normalize(vW-uCam),o=(uCam-vC)/vS; vec2 h=raySphere(o,rd,1.32); if(h.y<0.) discard; h.x=max(h.x,0.); float N=uSteps,dt=(h.y-h.x)/N,j=ignT(gl_FragCoord.xy+vK.x*50.); vec4 c=vec4(0);
      vec3 warm=vec3(1.,.34,.13),cool=vec3(.14,.30,1.),base=mix(cool,warm,vK.y); vec3 sd=hash31(vK.x*211.+3.);
      for(float i=0.;i<N;i++){ vec3 p=o+rd*(h.x+(i+j)*dt); float r=length(p); float env=exp(-r*r*2.1)*smoothstep(1.32,.9,r); vec3 w=p*.42+sd+vec3(uTime*.02,uTime*.013,0.); vec4 t=tn(w),t2=tn(w*2.1+.3+t.rgb*.12); float fil=smoothstep(.70,.98,ridge(t2.r)),lump=smoothstep(.42,.75,t.b*.6+t2.b*.4);
        float q=0.; vec3 qc=vec3(0); // flux tubes meet in the middle and end on the quarks
        for(float k=0.;k<3.;k++){ float a=k*2.0944+uTime*(.10+.05*sd.x)+sd.y*6.; vec3 e=vec3(cos(a),sin(a)*.8,sin(a+sd.z*6.)*.6)*(.36+.10*sin(uTime*.37+k*2.+sd.x*9.)); if(k<.5&&vK.x<.001) e=vec3(-.384,.233,.140); float u=sat(dot(p,e)/dot(e,e)),dl=length(p-e*u),dq=length(p-e); float tube=exp(-dl*dl*110.),dot_=exp(-dq*dq*420.); q+=tube*.5; qc+=tube*vec3(.7,.5,1.)*.7+dot_*(k<.5?vec3(9.,1.1,.9):k<1.5?vec3(.9,7.,1.6):vec3(1.2,2.2,10.)); }
        q*=mix(.35,1.,uBig); float d=env*(.10+.75*lump+1.5*fil)+q*env*2.; float a=1.-exp(-d*dt*2.6); float key=dot(p,uKeyDir)*.5+.5; vec3 col=base*(.03+.34*lump*lump)*(.18+1.2*key*key)+base*exp(-r*r*5.)*.16+mix(base,vec3(1.,.9,.95),.25)*fil*fil*fil*1.5*(.25+.9*key)+qc*mix(.12,1.15,uBig); c.rgb+=(1.-c.a)*a*col; c.a+=(1.-c.a)*a; }
      gl_FragColor=c*uA*vK.z; }`;
  const nuclei = (id, P, protons, radius, { min = 0.0004, max = 1e9, unit = fm, pos, lead = false }) => { // radius: nucleon drawn radius in fm
    const n = P.length, g = new THREE.InstancedBufferGeometry(), buf = new Float32Array(n * 4), kd = new Float32Array(n * 3), ix = P.map((_, i) => i); g.index = Pass.quad.index; g.setAttribute('position', Pass.quad.attributes.position);
    const aP = new THREE.InstancedBufferAttribute(buf, 4), aK = new THREE.InstancedBufferAttribute(kd, 3); aP.setUsage(THREE.DynamicDrawUsage); aK.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iP', aP); g.setAttribute('iK', aK); g.instanceCount = n;
    const uni = { uA: { value: 1 }, uSteps: { value: 12 }, uBig: { value: 0 } }; const m = new THREE.Mesh(g, material({ ...OVER, uniforms: uni, vert: /* glsl */`attribute vec4 iP; attribute vec3 iK; varying vec3 vC,vW; varying float vS; varying vec4 vK; void main(){ vec4 c=modelMatrix*vec4(iP.xyz,1.); vS=length(modelMatrix[0].xyz)*iP.w; vC=c.xyz; vK=vec4(iK,0); vec3 d=c.xyz-uCam; float D=length(d),R=vS*1.33; vec3 f=d/D,x=normalize(cross(f,vec3(.01,1.,.0))),y=cross(x,f); float e=D>R*1.05?R*D/sqrt(D*D-R*R):R*3.; vW=c.xyz+(x*position.x+y*position.y)*e; if(D<R*1.05){ mat3 v=transpose(mat3(viewMatrix)); vW=uCam-v[2]+v[0]*position.x+v[1]*position.y; } gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`, frag: nucleon })); m.frustumCulled = false;
    world.add(id, m, { scene: 'vol', unit, min, max, pos, radius: 1.2, update: s => { const c = U.uCam.value, k = unit / s.W, t = s.time, pz = m.position; // sort back to front, with a little Fermi motion
      const Q = P.map((p, i) => { const w = i ? 0.10 : 0; return [p[0] + w * Math.sin(t * 0.9 + i * 2.1), p[1] + w * Math.sin(t * 1.1 + i * 1.3), p[2] + w * Math.sin(t * 0.8 + i * 3.7)]; }), D = Q.map(q => (q[0] * k + pz.x - c.x) ** 2 + (q[1] * k + pz.y - c.y) ** 2 + (q[2] * k + pz.z - c.z) ** 2); ix.sort((a, b) => D[b] - D[a]);
      const big = radius * 2 * unit / s.W, hush = lead ? 1 - 0.86 * smooth(0.2, 0.36, big) : 1; ix.forEach((i, o) => { buf.set([...Q[i], radius], o * 4); kd.set([(i * 0.618) % 1, protons.has(i) ? 1 : 0, i || !lead ? hush : 1], o * 3); }); aP.needsUpdate = aK.needsUpdate = true; uni.uBig.value = smooth(0.06, 0.3, big); uni.uSteps.value = Math.round(pick(8, 6) + pick(26, 12) * smooth(0.03, 0.4, big)); uni.uA.value = 1 - smooth(3, 17, big); } });
    return m; };
  const NUC = J.byId.c12nucleus.pos.map(v => v / fm), PRO = J.byId.proton.pos.map(v => v / fm);
  const c12 = place(12, 5, 1.62, 2.1, PRO.map((v, i) => v - NUC[i]));
  nuclei('c12nucleus', c12, new Set([0, 2, 5, 7, 8, 10]), 0.86, { min: 0.0006, lead: true });
  const au = place(197, 21, 1.72, 5.2); nuclei('goldnucleus', au, new Set(au.map((_, i) => i).filter(i => (i * 0.401) % 1 < 79 / 197)), 0.86, { min: 0.002, max: 60 });
  sizeRing(world, 'proton', { col: [1, 0.75, 0.6], lo: 0.12, hi: 1.1, gain: 0.8 });

  // ---- atoms: column density of the real orbitals, dots drawn from the same distribution
  const TINT = { H: [0.62, 0.80, 1.0], C: [0.55, 0.42, 1.0], N: [0.32, 0.5, 1.0], O: [1.0, 0.36, 0.42], P: [1.0, 0.62, 0.25] }, tCol = { value: columnTable() };
  const cloud = (el, extra = {}) => { const u = { tCol, uTint: { value: V(...TINT[el]) }, uEl: { value: ELS.indexOf(el) }, uA: { value: 1 }, uFr: { value: 1 }, ...extra };
    return [billboard(/* glsl */`varying vec2 vQ; varying vec3 vC; varying float vS; uniform vec3 uTint; uniform float uEl,uA;
      void main(){ float r=length(vQ); if(r>1.) discard; float b=r*330.; float s=column(max(b,vS<.02?2.:0.),uEl); vec3 q=vec3(vQ*.6,uTime*.02); float n=tn(q+.2).r*.6+tn(q*2.7).b*.4; s*=.62+.76*n; gl_FragColor=vec4(cloudCol(s,uTint)*uA*smoothstep(1.,.75,r),1.); }`.replace('void main', CLOUD + '\nvoid main'), u, ADD, 330), u]; };
  const dots = (g, tint) => { const u = { uTint: { value: V(...tint) }, uSize: { value: 0.0012 }, uGain: { value: 1 } }; const m = new THREE.Mesh(g, material({ ...ADD, uniforms: u, vert: POINTS, frag: `varying vec2 vQ; varying float vI; uniform vec3 uTint; void main(){ float r=dot(vQ,vQ); gl_FragColor=vec4(uTint*vI*exp(-r*1.1),1.); }` })); m.frustumCulled = false; return [m, u]; };
  const atom = (id, el, n, tint, seed, shape) => { const G = new THREE.Group(), [c, u] = cloud(el), [d, v] = dots(cloudPoints(el, n, seed, shape), tint); G.add(c, d); G.userData = { u, v }; return G; };
  // carbon: 2s2 2p2 bonded in DNA, so the four outer electrons lean toward its four neighbours (sp3)
  const tet = [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]].map(v => A.norm(v)), sp3 = (o, i, Q) => { const r = Math.hypot(o[i], o[i + 1], o[i + 2]); if (r < 28) return true; const m = Math.max(...tet.map(t => (t[0] * o[i] + t[1] * o[i + 1] + t[2] * o[i + 2]) / r)); return Q() < 0.22 + 0.78 * Math.max(0, m) ** 6; };
  const C = atom('carbon', 'C', 9000, [0.95, 0.85, 1.6], 3, sp3);
  world.add('carbon', C, { scene: 'glow', unit: pm, min: 0.02, max: 2e5, radius: 1.2, pos: () => J.byId.c12nucleus.pos, update: s => { const f = s.frac, a = (1 - smooth(-9.02, -8.72, s.L)); C.userData.u.uA.value = a * (0.05 + 0.95 * (1 - smooth(2, 60, f))) * (1 - 0.65 * smooth(1.1, 1.8, Math.log10(f))); C.userData.v.uGain.value = 0.62 * a * (1 - smooth(8, 40, f)); C.visible = a > 0.01; } });
  const Hy = atom('hatom', 'H', 7000, [0.75, 0.95, 1.5], 9); world.add('hatom', Hy, { scene: 'glow', unit: pm, min: 0.02, max: 40, radius: 2.6, update: s => { const a = 1 - smooth(0.05, 0.022, s.frac) ; const g = a * (1 - smooth(4, 14, s.frac)); Hy.userData.u.uA.value = g * 1.25; Hy.userData.v.uGain.value = g * 0.7; } });
  sizeRing(world, 'hatom', { col: [0.65, 0.8, 1], lo: 0.12, hi: 1.2, gain: 0.7, label: (s, a) => ui.labels.push({ p: s.p, dx: 0, dy: s.frac * s.p.k * innerWidth / 2 + 20, text: 'Bohr diameter: the electron is found most often at this distance', a: Math.min(1, a * 1.5), align: 'center', size: 0.95, col: '190,215,255' }) });
  // water: 95.72 pm bonds at 104.52 degrees
  const W3 = new THREE.Group(), half = 104.52 / 2 * Math.PI / 180, wa = [['O', [0, 12, 0], 6000, [1.5, 0.75, 0.75]], ['H', [95.72 * Math.sin(half), 12 - 95.72 * Math.cos(half), 0], 1500, [0.8, 1, 1.4]], ['H', [-95.72 * Math.sin(half), 12 - 95.72 * Math.cos(half), 0], 1500, [0.8, 1, 1.4]]].map(([el, p, n, t], i) => { const a = atom('water', el, n, t, 31 + i); a.position.set(...p); W3.add(a); return a; });
  world.add('water', W3, { scene: 'glow', unit: pm, min: 0.02, max: 30, radius: 1.6, update: s => { const g = smooth(0.022, 0.05, s.frac) * (1 - smooth(4, 12, s.frac)), B0 = s.pose.B; W3.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(V(...B0[0]), V(...B0[1]), V(...B0[2]))); W3.rotateY(0.5 + 0.1 * s.time * 0.3); W3.rotateZ(0.35 + 0.06 * Math.sin(s.time * 0.5)); wa.forEach((a, i) => { a.userData.u.uA.value = g; a.userData.v.uGain.value = g * 0.6; }); } });

  ctx.onFrame.push(pose => {
    const L = pose.L, l2 = L * Math.log2(10), a = 1 - smooth(-15.9, -14.75, L); field.visible = a > 0.003; pairs.visible = a > 0.02;
    const f = field.material.uniforms; f.uA.value = a; f.uOct.value = l2 - Math.floor(l2); f.uOct0.value = Math.floor(l2); pairs.material.uniforms.uA.value = a * 0.9;
    const q = J.toFrame([0, 0, 0], pose), M = pose.B; f.uQ.value.set(...[0, 1, 2].map(i => M[0][i] * q[0] + M[1][i] * q[1] + M[2][i] * q[2]));
  });
}
