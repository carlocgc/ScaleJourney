// Models in the film's compact format (tools/prep/mesh.py), and the surface shader they share.
import * as THREE from '../../vendor/three.module.js';
import { material } from './pipeline.js';
import { LIGHT } from './glsl.js';

/** Fetch a .mesh.gz into a BufferGeometry: 1 unit = the model's size axis. `userData` keeps the header. */
export async function loadMesh(world, url) {
  const buf = await world.bin(url), n = new DataView(buf).getUint32(0, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
  let o = 4 + n; const N = h.n, q = new Int16Array(buf, o, N * 4); o += N * 8; const nt = new Int8Array(buf, o, N * 4); o += N * 4;
  const g = new THREE.BufferGeometry(), P = new Float32Array(N * 3), A = new Uint8Array(N * 2), M = new Int8Array(N * 3);
  for (let i = 0; i < N; i++) { for (let k = 0; k < 3; k++) { P[i * 3 + k] = q[i * 4 + k] / 32767 * h.half[k]; M[i * 3 + k] = nt[i * 4 + k]; } A[i * 2] = (q[i * 4 + 3] / 32767 + 1) * 127.5; A[i * 2 + 1] = nt[i * 4 + 3] + 128; }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(M, 3, true)); g.setAttribute('aux', new THREE.BufferAttribute(A, 2, true));
  if (h.uv) { g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(buf, o, N * 2), 2, true)); o += N * 4; }
  if (h.col) { g.setAttribute('tint', new THREE.BufferAttribute(new Uint8Array(buf, o, N * 4), 4, true)); o += N * 4; }
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, o, h.tri * 3), 1)); g.userData = h; return g;
}

const VARY = /* glsl */`varying vec3 vP,vN,vL; varying vec2 vUv; varying vec2 vAux; varying vec4 vTint;`;
export const VERT_SURF = /* glsl */`
attribute vec2 aux; attribute vec4 tint;
#ifdef USE_INSTANCING_
attribute mat4 inst;
#endif
VERTEX_HEAD
void main(){ vec3 pos=position,nor=normal; vL=position; vUv=uv; vAux=aux; vTint=tint; mat4 m=modelMatrix;
  #ifdef USE_INSTANCING_
  m=modelMatrix*inst;
  #endif
  VERTEX_BODY
  vec4 w=m*vec4(pos,1.); vP=w.xyz; vN=mat3(m)*nor; gl_Position=projectionMatrix*viewMatrix*w; }`;

/**
 * A lit surface. `body` is GLSL that edits `s` (a Surf) and may set `glow` (emitted light). In scope:
 * p frame position, n normal, v to the camera, l local position, ao, thick, tint, vUv.
 */
export function surface({ body = '', head = '', uniforms, vertHead = '', vertBody = '', instanced = false, attrs = {}, cast = true, post = '', ...rest } = {}) {
  const lib = LIGHT + VARY;
  return material({
    lib, uniforms, cast, defines: instanced ? { USE_INSTANCING_: 1 } : {}, ...rest,
    vert: VERT_SURF.replace('VERTEX_HEAD', vertHead).replace('VERTEX_BODY', vertBody),
    frag: `${head}
void main(){ vec3 p=vP,n=normalize(vN),v=normalize(uCam-vP),l=vL; if(!gl_FrontFacing) n=-n; float ao=sat(vAux.x),thick=sat(vAux.y); vec4 tint=clamp(vTint,0.,1.); /* multisampling reads a little past the edge of a triangle */ vec3 glow=vec3(0); float alpha=1.;
  Surf s=surf(n,v,vec3(.5),.6); s.ao=ao; ${body}
  s.shadow*=shadow(p,normalize(vN)*sign(dot(vN,v)));
  vec3 c=lit(s)+glow; ${post} gl_FragColor=vec4(c,alpha); }`,
  });
}
/** Perturb a normal by the gradient of a height function h(vec3), sampled in local space. */
export const BUMP = /* glsl */`
#define BUMP(n,h,q,e,k) normalize(n-(k)*((vec3(h(q+vec3(e,0,0)),h(q+vec3(0,e,0)),h(q+vec3(0,0,e)))-h(q))/(e)-dot(n,(vec3(h(q+vec3(e,0,0)),h(q+vec3(0,e,0)),h(q+vec3(0,0,e)))-h(q))/(e))*n))
`;

/** Give a plain three geometry the attributes `surface` expects. */
export function dress(g, ao = 1, thick = 1) {
  const n = g.attributes.position.count; if (!g.attributes.aux) { const a = new Uint8Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = ao * 255; a[i * 2 + 1] = thick * 255; } g.setAttribute('aux', new THREE.BufferAttribute(a, 2, true)); }
  return g;
}
/** Instanced copy of a geometry with one matrix each. */
export function instanced(g, matrices, extra = {}) {
  const ig = new THREE.InstancedBufferGeometry(); ig.index = g.index; for (const k in g.attributes) ig.setAttribute(k, g.attributes[k]);
  const a = new Float32Array(matrices.length * 16); matrices.forEach((m, i) => a.set(m.elements ?? m, i * 16));
  ig.setAttribute('inst', new THREE.InstancedBufferAttribute(a, 16)); for (const k in extra) ig.setAttribute(k, new THREE.InstancedBufferAttribute(extra[k], extra[k].length / matrices.length)); ig.instanceCount = matrices.length; return ig;
}
