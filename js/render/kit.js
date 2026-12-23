// Small tools shared by the space stages: ribbons of constant screen width, point clouds, box volumes, star colour.
import * as THREE from '../../vendor/three.module.js';
import { material, Pass } from './pipeline.js';

export const ADD = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false };
export const OVER = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, depthWrite: false, depthTest: false };

/** Linear sRGB colour of a black body at T kelvin, brightest channel 1. CIE 1931 fits: Wyman, Sloan & Shirley 2013. */
export function blackbody(T) {
  const g = (l, m, a, b) => Math.exp(-0.5 * ((l - m) / (l < m ? a : b)) ** 2); let X = 0, Y = 0, Z = 0;
  for (let l = 380; l <= 780; l += 5) { const p = l ** -5 / (Math.exp(1.4387769e7 / (l * T)) - 1);
    X += p * (1.056 * g(l, 599.8, 37.9, 31) + 0.362 * g(l, 442, 16, 26.7) - 0.065 * g(l, 501.1, 20.4, 26.2)); Y += p * (0.821 * g(l, 568.8, 46.9, 40.5) + 0.286 * g(l, 530.9, 16.3, 31.1)); Z += p * (1.217 * g(l, 437, 11.8, 36) + 0.681 * g(l, 459, 26, 13.8)); }
  const c = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z].map(v => Math.max(v, 0)), m = Math.max(...c); return c.map(v => v / m);
}

/** A polyline that is always `px` pixels wide. `weight(u)` fades it along its length. Local units are the node's. */
export function ribbon(pts, { col = [1, 1, 1], px = 1.3, weight = () => 1, depthTest = true, dash = 0 } = {}) {
  const n = pts.length, P = new Float32Array(n * 6), N = new Float32Array(n * 6), K = new Float32Array(n * 6), I = [];
  pts.forEach((p, i) => { const q = i < n - 1 ? pts[i + 1] : p.map((v, k) => 2 * v - pts[i - 1][k]); for (const s of [0, 1]) { const o = (i * 2 + s) * 3; P.set(p, o); N.set(q, o); K.set([s * 2 - 1, i / (n - 1), weight(i / (n - 1))], o); } if (i < n - 1) I.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('nx', new THREE.BufferAttribute(N, 3)); g.setAttribute('kk', new THREE.BufferAttribute(K, 3)); g.setIndex(I);
  const u = { uCol: { value: new THREE.Vector3(...col) }, uA: { value: 1 }, uWpx: { value: px } };
  const m = new THREE.Mesh(g, material({ ...ADD, depthTest, side: THREE.DoubleSide, uniforms: u,
    vert: 'attribute vec3 nx,kk; varying vec3 vK; uniform float uWpx; void main(){ mat4 m=projectionMatrix*viewMatrix*modelMatrix; vec4 a=m*vec4(position,1.),b=m*vec4(nx,1.); vec2 d=(b.xy*a.w-a.xy*b.w)*vec2(1.,1./uAspect)*sign(a.w*b.w); d/=max(length(d),1e-20); vK=kk; gl_Position=a+vec4(vec2(-d.y,d.x*uAspect)*kk.x*(uWpx+1.)*uPxr*uPx*a.w,0.,0.); }',
    frag: `varying vec3 vK; uniform vec3 uCol; uniform float uA,uWpx; void main(){ float e=abs(vK.x)*(uWpx+1.); float p=smoothstep(uWpx*.5+1.,max(uWpx*.5-.5,0.),e*.5+.25)*1.; ${dash ? `p*=smoothstep(.46,.54,abs(fract(vK.y*${dash.toFixed(1)})-.5)*2.);` : ''} gl_FragColor=vec4(uCol*p*vK.z*uA,1.); }` }));
  m.frustumCulled = false; m.userData.noShadow = true; m.userData.u = u; return m;
}

/** Additive points. data: x, y, z, brightness per point; colour: optional r, g, b per point. Size in pixels at 1080p. */
export function points(data, { colour, col = [1, 1, 1], size = 1.2, gain = 1, max = 3, depthTest = true, soft = 2.2, grow = 0.33 } = {}) {
  const n = data.length / 4, g = new THREE.InstancedBufferGeometry(); g.index = Pass.quad.index; g.setAttribute('position', Pass.quad.attributes.position);
  g.setAttribute('iP', new THREE.InstancedBufferAttribute(data, 4)); g.setAttribute('iC', colour ? new THREE.InstancedBufferAttribute(colour, 3, colour instanceof Uint8Array) : new THREE.InstancedBufferAttribute(new Float32Array(3).fill(1), 3, false, 1e9)); g.instanceCount = n;
  const u = { uCol: { value: new THREE.Vector3(...col) }, uGain: { value: gain }, uSize: { value: size }, uMax: { value: max }, uR0: { value: 0 } };
  const m = new THREE.Mesh(g, material({ ...ADD, depthTest, uniforms: u,
    vert: `attribute vec4 iP; attribute vec3 iC; varying vec2 vQ; varying vec3 vC; uniform float uSize,uGain,uMax,uR0; uniform vec3 uCol; void main(){ vec4 c=projectionMatrix*viewMatrix*modelMatrix*vec4(iP.xyz,1.); float f=iP.w*uGain; float R=uSize*uPxr*(1.+min(uMax,pow(f,${grow.toFixed(2)})*.8)); vC=iC*uCol*min(f,14.)/(1.+.5*min(f,8.)); vQ=position.xy*2.6; if(c.w<=.02||f<.004){ gl_Position=vec4(2,2,2,1); return; } gl_Position=vec4(c.xy/c.w+position.xy*2.6*R*2.*uPx*vec2(1.,uAspect),c.z/c.w,1.); }`,
    frag: `varying vec2 vQ; varying vec3 vC; void main(){ float r=dot(vQ,vQ); gl_FragColor=vec4(vC*(exp(-r*${soft.toFixed(2)})+.015*exp(-r*.4)),1.); }` }));
  m.frustumCulled = false; m.userData.noShadow = true; m.userData.u = u; return m;
}

/** A ray-marched volume in a box of half-size `half`, local units. The body sees o, d (local), t0, t1, j (dither), and fills vec4 acc (premultiplied). */
export function volume(half, frag, { uniforms = {}, head = '', over = OVER } = {}) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(half[0] * 2, half[1] * 2, half[2] * 2), material({ ...over, side: THREE.BackSide, uniforms,
    vert: 'varying vec3 vL,vO; void main(){ vL=position; mat3 r=mat3(modelMatrix); float s=dot(r[0],r[0]); vO=transpose(r)*(uCam-modelMatrix[3].xyz)/s; gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }',
    frag: `varying vec3 vL,vO; ${head}
    void main(){ vec3 o=vO,d=normalize(vL-vO); vec2 h=rayBox(o,d,vec3(${half.map(v => v.toFixed(4)).join(',')})); if(h.y<0.) discard; float t0=max(h.x,0.),t1=h.y,j=ignT(gl_FragCoord.xy); vec4 acc=vec4(0); ${frag} gl_FragColor=acc; }` }));
  m.frustumCulled = false; m.userData.noShadow = true; return m;
}

/** Up to a million plain points: positions, brightness 0..1, colour bytes. Far lighter than `points`. */
export function dots(P, I, C, { size = 1.3, gain = 1, max = 3.5, near = 0.02, atten = 0 } = {}) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('aI', new THREE.BufferAttribute(I, 1, I instanceof Uint8Array)); g.setAttribute('aC', new THREE.BufferAttribute(C, 3, C instanceof Uint8Array));
  const u = { uGain: { value: gain }, uSize: { value: size }, uMax: { value: max }, uAtt: { value: atten }, uSlab: { value: 0 }, uDec: { value: 0 }, uPole: { value: new THREE.Vector3(0, 1, 0) } };
  const m = new THREE.Points(g, material({ ...ADD, depthTest: false, uniforms: u,
    vert: `attribute float aI; attribute vec3 aC; varying vec3 vC; uniform float uGain,uSize,uMax,uAtt,uSlab,uDec; uniform vec3 uPole; void main(){ vec4 c=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); float z=(c.w-2.572)/.085,q=dot(normalize(position),uPole)/.055; float f=aI*uGain*mix(1.,exp(-z*z),uSlab)*mix(1.,.10+exp(-q*q)*1.3,uDec)*mix(1.,pow(2.57/max(c.w,.05),2.),uAtt); float s=uSize*uPxr*(1.+min(pow(f,.4)*.6,uMax)); gl_PointSize=s+1.; vC=aC*f*(uSize*uSize*uPxr*uPxr*2.)/(s*s)*smoothstep(.02,.25,c.w); gl_Position=c.w<${near.toFixed(3)}||f<.002?vec4(2,2,2,1):c; }`,
    frag: 'varying vec3 vC; void main(){ vec2 q=gl_PointCoord*2.-1.; gl_FragColor=vec4(min(vC,vec3(30.))*exp(-dot(q,q)*2.4),1.); }' }));
  m.frustumCulled = false; m.userData.noShadow = true; m.userData.u = u; return m;
}

/** Little galaxies: real size where they are big enough to show it, a point where they are not. D: x, y, z, diameter (local units), per galaxy; T: 0 spiral .. 1 elliptical. */
export function galaxies(D, T, { gain = 1, min = 1.5 } = {}) {
  const n = D.length / 4, g = new THREE.InstancedBufferGeometry(); g.index = Pass.quad.index; g.setAttribute('position', Pass.quad.attributes.position); g.setAttribute('iP', new THREE.InstancedBufferAttribute(D, 4)); g.setAttribute('iT', new THREE.InstancedBufferAttribute(T, 1)); g.instanceCount = n;
  const u = { uGain: { value: gain }, uMin: { value: min } };
  const m = new THREE.Mesh(g, material({ ...ADD, depthTest: false, uniforms: u,
    vert: `attribute vec4 iP; attribute float iT; varying vec2 vQ; varying vec4 vK; uniform float uGain,uMin; void main(){ vec4 c=projectionMatrix*viewMatrix*modelMatrix*vec4(iP.xyz,1.); float s=length(modelMatrix[0].xyz)*iP.w*.5*${(1 / (2 * Math.tan(11 * Math.PI / 180))).toFixed(4)}*2./c.w; float lo=uMin*uPxr*uPx,R=max(s*1.25,lo); vec3 h=hash33(iP.xyz*1.7+3.1); vK=vec4(h.x,iT,sat(s/lo/3.),uGain*min(1.,pow(s/lo,1.15)+.06)); float a=h.y*6.283,sq=mix(mix(.12,1.,h.z),mix(.55,1.,h.z),iT); vec2 q=position.xy*1.; vQ=q*2.; vec2 e=vec2(q.x,q.y*mix(1.,sq,vK.z)); e=vec2(e.x*cos(a)-e.y*sin(a),e.x*sin(a)+e.y*cos(a)); if(c.w<.03){ gl_Position=vec4(2,2,2,1); return; } gl_Position=vec4(c.xy/c.w+e*R*4.*vec2(1.,uAspect),0.,1.); }`,
    frag: 'varying vec2 vQ; varying vec4 vK; void main(){ float r=length(vQ); if(r>1.) discard; float big=vK.z; float core=exp(-r*mix(7.,15.,big))*1.6,disc=exp(-r*4.2)*(1.-vK.y); float a=atan(vQ.y,vQ.x),sp=pow(.5+.5*cos(2.*a-log(max(r,.03))*5.5+vK.x*6.),2.); float n=tn(vec3(vQ*.35+vK.x*9.,vK.x)).r; disc*=mix(1.,(.25+1.5*sp)*(.5+n),big*(1.-vK.y)); float ell=exp(-r*5.5)*vK.y; vec3 c=vec3(1.,.80,.56)*(core+ell*1.1)+vec3(.55,.70,1.)*disc*1.0; gl_FragColor=vec4(c*vK.w*smoothstep(1.,.75,r),1.); }' }));
  m.frustumCulled = false; m.userData.noShadow = true; m.userData.u = u; return m;
}

/** Many polylines in one draw: data[line * steps * 3]. Light runs along them toward their end. */
export function strands(data, lines, steps, { col = [1, 1, 1], col2 = col, px = 1.1 } = {}) {
  const n = lines * steps, P = new Float32Array(n * 6), N = new Float32Array(n * 6), K = new Float32Array(n * 6), I = new Uint32Array(lines * (steps - 1) * 6); let k = 0;
  for (let l = 0; l < lines; l++) for (let i = 0; i < steps; i++) { const a = (l * steps + i) * 3, b = i < steps - 1 ? a + 3 : a - 3, s = i < steps - 1 ? 1 : -1; for (const e of [0, 1]) { const o = ((l * steps + i) * 2 + e) * 3; for (let c = 0; c < 3; c++) { P[o + c] = data[a + c]; N[o + c] = data[a + c] + s * (data[b + c] - data[a + c]); } K[o] = e * 2 - 1; K[o + 1] = i / (steps - 1); K[o + 2] = (l * 0.6180339) % 1; } if (i < steps - 1) { const v = (l * steps + i) * 2; I.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], k); k += 6; } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('nx', new THREE.BufferAttribute(N, 3)); g.setAttribute('kk', new THREE.BufferAttribute(K, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
  const u = { uA: { value: 1 }, uWpx: { value: px }, uC1: { value: new THREE.Vector3(...col) }, uC2: { value: new THREE.Vector3(...col2) } };
  const m = new THREE.Mesh(g, material({ ...ADD, depthTest: false, side: THREE.DoubleSide, uniforms: u,
    vert: 'attribute vec3 nx,kk; varying vec3 vK; uniform float uWpx; void main(){ mat4 m=projectionMatrix*viewMatrix*modelMatrix; vec4 a=m*vec4(position,1.),b=m*vec4(nx,1.); vec2 d=(b.xy*a.w-a.xy*b.w)*vec2(1.,1./uAspect)*sign(a.w*b.w); d/=max(length(d),1e-20); vK=kk; gl_Position=a+vec4(vec2(-d.y,d.x*uAspect)*kk.x*(uWpx+1.)*uPxr*uPx*a.w,0.,0.); }',
    frag: 'varying vec3 vK; uniform vec3 uC1,uC2; uniform float uA; void main(){ float p=1.-smoothstep(.25,1.,abs(vK.x)); float run=pow(.5+.5*sin((vK.y*2.2-uTime*.045-vK.z*7.)*6.283),6.); vec3 c=mix(uC1,uC2,smoothstep(0.,1.,vK.y))*(.10+.55*pow(vK.y,2.)+.75*run*(.2+vK.y)); gl_FragColor=vec4(c*p*uA*smoothstep(0.,.08,vK.y),1.); }' }));
  m.frustumCulled = false; m.userData.noShadow = true; m.userData.u = u; return m;
}
