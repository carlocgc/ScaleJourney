// Atoms as ray-traced spheres on quads: exact silhouettes, exact depth, a quarter of a million at a time.
import * as THREE from '../../vendor/three.module.js';
import { material, caps, SHADOW_DEPTH, Pass, U } from './pipeline.js';
import { COMMON, LIGHT } from './glsl.js';
import { LITE, pick } from '../quality.js';

const VDW = [1.2, 1.7, 1.55, 1.52, 1.8, 1.8, 1.4, 2.0].map(v => v / 10); // nm: H C N O P S Fe, bead (Bondi 1964)
/**
 * buf: ArrayBuffer of 8-byte atoms (i16 xyz, u8 occlusion, u8 element|group<<3) from tools/prep/atoms.py.
 * scale: local units per integer step (default 0.001 nm). palette: GLSL function body `vec3 pal(float e,float g,vec3 l)`.
 * matrices: optional array of Matrix4, one copy of the cloud each (drawn with an extra loop, not instancing).
 */
export function atomCloud(buf, { scale = 0.001, radius = 1, palette, uniforms = {}, sss = 0.35, rough = 0.42, count, big = false, wob = 0 } = {}) {
  if (LITE && !count) buf = shuffled(buf);
  const n = count ?? buf.byteLength / 8, g = new THREE.InstancedBufferGeometry(); g.index = Pass.quad.index; g.setAttribute('position', Pass.quad.attributes.position);
  const i16 = new THREE.InstancedInterleavedBuffer(new Int16Array(buf), 4), u8 = new THREE.InstancedInterleavedBuffer(new Uint8Array(buf), 8);
  g.setAttribute('iP', new THREE.InterleavedBufferAttribute(i16, 3, 0)); g.setAttribute('iK', new THREE.InterleavedBufferAttribute(u8, 2, 6)); g.instanceCount = n;
  const u = { uR: { value: radius }, uQ: { value: scale }, uA: { value: 1 }, uPx: U.uPx, uVdw: { value: big ? VDW.map(() => 1) : VDW }, uClip: { value: new THREE.Vector4(0, 0, 0, 0) }, ...uniforms };
  const VAR = `varying vec3 vC,vW,vL; varying vec3 vK; varying float vR; varying vec2 vQ; uniform float uA;
`;
  const hit = /* glsl */`vec3 rd=normalize(vW-uCam),o=uCam-vC; float b=dot(o,rd),q=dot(o,o)-vR*vR; vec3 pc=o-b*rd; float d2=dot(pc,pc),h=vR*vR-d2;`;
  const m = material({
    lib: LIGHT + VAR, uniforms: u, alphaToCoverage: true,
    vert: /* glsl */`attribute vec3 iP; attribute vec2 iK; uniform float uR,uQ,uVdw[8]; uniform vec4 uClip;
void main(){ vL=iP*uQ; ${wob ? `vL+=${wob.toFixed(4)}*(sin(uTime*vec3(1.1,1.3,.9)+iP.yzx*.004+iP.x*.01));` : ''} vec4 c=modelMatrix*vec4(vL,1.); float el=mod(iK.y,8.),k=length(modelMatrix[0].xyz); vK=vec3(iK.x/255.,el,floor(iK.y/8.)); vR=uVdw[int(el+.5)]*uR*k*uA; 
  float mn=uPx*.62; vR=max(vR,mn*${pick('step(.05,uA)', 'smoothstep(.02,.4,uA)')}); vC=c.xyz; vQ=position.xy*1.02;
#ifdef SHADOW
  vec3 f=normalize(uKeyDir),x=normalize(cross(f,vec3(.013,1.,.007))),y=cross(x,f); vW=c.xyz+(f+(x*position.x+y*position.y))*vR*1.02;
#else
  vec3 d=c.xyz-uCam; float D=length(d); vec3 f=d/D,x=normalize(cross(f,vec3(.013,1.,.007))),y=cross(x,f); float e=vR*D/sqrt(max(D*D-vR*vR,1e-9))*1.08+uPx; vW=c.xyz+(x*position.x+y*position.y)*e;
#ifdef EARLY
  vW=uCam+(vW-uCam)*max(1.-vR*1.02/D,.05); // the card touches the front of the sphere, so whatever hides it can reject it before it is shaded
#endif
#endif
  gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); if(uA<.02||(uClip.w>0.&&dot(c.xyz,uClip.xyz)>uClip.w)) gl_Position=vec4(2,2,2,1); }`,
    frag: /* glsl */`uniform mat4 projectionMatrix; vec3 pal(float e,float g,vec3 l){ ${palette} }
void main(){ ${hit} float px=uPx*(max(-b,0.)/2.57)*1.2, cov=sat((vR-sqrt(d2))/px+.5); if(cov<=.02) discard; float s=sqrt(max(h,0.)); vec3 p=uCam+rd*(-b-s),n=normalize(p-vC); if(h<=0.) n=normalize(pc);
  vec4 cp=projectionMatrix*viewMatrix*vec4(p,1.); gl_FragDepth=cp.z/cp.w*.5+.5;
  float ao=vK.x*vK.x*1.05; vec3 alb=pal(vK.y,vK.z,vL); Surf q2=surf(n,-rd,alb,${rough.toFixed(2)}); q2.ao=ao; q2.wrap=.35; q2.sss=alb*vec3(1.25,.9,.8)*${sss.toFixed(2)}*ao; q2.shadow=shadow(p,n)*mix(.25,1.,smoothstep(.0,.55,ao));
  vec3 c=lit(q2); float rim=pow(1.-sat(dot(n,-rd)),3.)*ao; c+=rim*uAmbUp*mix(vec3(.5),alb*1.6,.75)*(.2+.6*q2.shadow); c+=alb*uAmbUp*ao*(1.-q2.shadow)*.35; gl_FragColor=vec4(c,cov); }`,
    cast: `void main(){ float h=1.-dot(vQ,vQ); if(h<0.) discard; gl_FragDepth=gl_FragCoord.z+(1.02-sqrt(h))*vR/${SHADOW_DEPTH.toFixed(3)}; gl_FragColor=vec4(1); }`, // the light is parallel, so this is exact
  });
  if (caps.early) { early(m); early(m.userData.shadow); }
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.userData.u = u;
  if (LITE && !count) mesh.onBeforeRender = () => { const e = mesh.matrixWorld.elements, f = share(Math.hypot(e[0], e[1], e[2]) * (big ? 1 : 0.17) * radius / u.uPx.value); g.instanceCount = Math.ceil(n * f); u.uR.value = radius / Math.sqrt(f); };
  return mesh;
}
/** What part of a cloud to draw when its atoms are `px` pixels in radius. The rest is made up in size, so the same area stays covered. */
export const share = px => Math.min(1, Math.max(0.12, (px / 3.4) ** 2));
/** The same atoms in random order, so that any first part of the list is a fair sample of the whole. */
function shuffled(buf) { const a = new BigUint64Array(buf.slice(0)); let s = 1; for (let i = a.length - 1; i > 0; i--) { s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; const j = (s >>> 0) % (i + 1), t = a[i]; a[i] = a[j]; a[j] = t; } return a.buffer; }
/** Promises the GPU that a sphere is never nearer than its card, which keeps early depth rejection despite gl_FragDepth. */
function early(m) {
  const io = d => `#define varying ${d}\n#define attribute in\n#define texture2D texture\n#define EARLY\n`;
  m.isShaderMaterial = true; m.isRawShaderMaterial = true; m.type = 'RawShaderMaterial'; m.glslVersion = THREE.GLSL3;
  m.vertexShader = io('out') + m.vertexShader.replace(COMMON, COMMON + 'uniform mat4 modelMatrix,viewMatrix,projectionMatrix; in vec3 position;\n');
  m.fragmentShader = '#extension GL_EXT_conservative_depth : require\n' + io('in') + m.fragmentShader.replace(COMMON, COMMON + 'uniform mat4 viewMatrix; layout(location=0) out highp vec4 fragOut; layout(depth_greater) out highp float gl_FragDepth;\n#define gl_FragColor fragOut\n');
}
/** Build the 8-byte atom format from plain arrays [[x,y,z,ao(0-1),element,group], ...], x in units of `scale`. */
export function pack(list, scale = 0.001) {
  const b = new ArrayBuffer(list.length * 8), i = new Int16Array(b), u = new Uint8Array(b);
  list.forEach((a, k) => { i[k * 4] = Math.round(a[0] / scale); i[k * 4 + 1] = Math.round(a[1] / scale); i[k * 4 + 2] = Math.round(a[2] / scale); u[k * 8 + 6] = Math.round((a[3] ?? 1) * 255); u[k * 8 + 7] = (a[4] ?? 1) | (a[5] ?? 0) << 3; }); return b;
}
/** Occlusion for a procedural cloud of beads: how much of the sky each one sees, by a coarse voxel march. */
export function occlude(list, cell, reach = 6, k = 0.5) {
  const map = new Map(), key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512, q = v => Math.floor(v / cell);
  for (const a of list) { const h = key(q(a[0]), q(a[1]), q(a[2])); map.set(h, Math.min(1.4, (map.get(h) ?? 0) + 0.5)); }
  const D = []; for (let i = 0; i < 26; i++) { const p = Math.acos(1 - 2 * (i + 0.5) / 26), t = 10.166 * i; D.push([Math.cos(t) * Math.sin(p), Math.sin(t) * Math.sin(p), Math.cos(p)]); }
  let mx = 0; for (const a of list) { let v = 0; for (const d of D) { let s = 0; for (let r = 1.5; r <= reach; r++) s += map.get(key(q(a[0] + d[0] * r * cell), q(a[1] + d[1] * r * cell), q(a[2] + d[2] * r * cell))) ?? 0; v += Math.exp(-s * k); } a[3] = v / 26; mx = Math.max(mx, a[3]); }
  for (const a of list) a[3] = Math.min(1, a[3] / mx * 1.05); return list;
}
