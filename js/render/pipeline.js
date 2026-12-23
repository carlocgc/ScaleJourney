import * as THREE from '../../vendor/three.module.js';
import { COMMON, VERT_SCREEN } from './glsl.js';
import { HFOV, CAM_DIST } from '../engine.js';
import { LITE, pick } from '../quality.js';

const HF = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false };
const BLOOM_MIPS = 7;

/** Uniforms every shader shares, by reference. */
export const caps = { early: false, msaa: true }; // early depth rejection for the atoms; whether edges can be smoothed by multisampling
export const U = {
  uTime: { value: 0 }, uFilm: { value: 0 }, uL: { value: 0 }, uW: { value: 1 }, uPx: { value: 1 / 1920 }, uPxr: { value: 1 }, uAspect: { value: 16 / 9 },
  uRes: { value: new THREE.Vector2(1920, 1080) }, uCam: { value: new THREE.Vector3() },
  uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKeyCol: { value: new THREE.Vector3(1, 1, 1) },
  uAmbUp: { value: new THREE.Vector3() }, uAmbDn: { value: new THREE.Vector3() }, uRim: { value: new THREE.Vector3() },
  uHole: { value: new THREE.Vector4() }, uNoise: { value: null }, uDepth: { value: null },
  uShadow: { value: null }, uShadowMat: { value: new THREE.Matrix4() }, uShadowOn: { value: 0 }, uShadowSoft: { value: 1 },
};

/** ShaderMaterial with the common code and shared uniforms in place. */
export function material({ vert, frag, uniforms = {}, lib = '', cast, ...rest }) {
  if (rest.alphaToCoverage && !caps.msaa) frag = frag.replace(/}\s*$/, 'if(gl_FragColor.a<ign(gl_FragCoord.xy)*.98+.01) discard; }');
  const all = { ...U, ...uniforms }; // `cast` true or a fragment shader: the same geometry can throw a shadow
  const m = new THREE.ShaderMaterial({ vertexShader: COMMON + lib + vert, fragmentShader: '#define FRAG\n' + COMMON + lib + frag, uniforms: all, ...rest });
  if (cast) m.userData.shadow = new THREE.ShaderMaterial({ vertexShader: '#define SHADOW\n' + COMMON + lib + vert, fragmentShader: '#define SHADOW\n#define FRAG\n' + COMMON + (cast === true ? 'void main(){ gl_FragColor=vec4(1); }' : lib + cast), uniforms: all, side: THREE.DoubleSide, defines: rest.defines ?? {} });
  return m;
}

export const SHADOW_DEPTH = 11.9; // how far the shadow camera sees
const SH = 1.0; // the shadow map covers this many view widths either side of the subject
class Shadow {
  constructor() {
    const N = pick(3072, 1280); this.rt = new THREE.WebGLRenderTarget(N, N, { depthTexture: new THREE.DepthTexture(N, N, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.cam = new THREE.OrthographicCamera(-SH, SH, SH, -SH, 0.1, 0.1 + SHADOW_DEPTH); U.uShadow.value = this.rt.depthTexture; this.black = new THREE.Vector3();
  }
  render(r, scene) {
    const swap = [], hide = [];
    for (const root of scene.children) if (root.visible && !root.userData.noCast) root.traverseVisible(o => { if (!o.isMesh) return; const m = o.material.userData.shadow; if (m && !o.userData.noShadow) swap.push([o, o.material, m]); else hide.push(o); });
    for (const root of scene.children) if (root.visible && root.userData.noCast) root.traverseVisible(o => { if (o.isMesh) hide.push(o); });
    U.uShadowOn.value = +(swap.length > 0); if (!swap.length) return;
    const k = U.uKeyDir.value, c = this.cam, cam = U.uCam.value.clone(), at = this.at ?? this.black;
    c.position.copy(k).multiplyScalar(6).add(at); c.up.set(0, Math.abs(k.y) > 0.95 ? 0 : 1, Math.abs(k.y) > 0.95 ? 1 : 0); c.lookAt(at); c.updateMatrixWorld(); c.updateProjectionMatrix();
    U.uShadowMat.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); U.uCam.value.copy(k).multiplyScalar(4000); // impostors must face the light
    swap.forEach(([o, , m]) => { o.material = m; }); hide.forEach(o => { o.visible = false; });
    const tex = U.uShadow.value; U.uShadow.value = null;
    r.setRenderTarget(this.rt); r.clear(true, true, false); r.render(scene, c);
    U.uShadow.value = tex; swap.forEach(([o, m]) => { o.material = m; }); hide.forEach(o => { o.visible = true; }); U.uCam.value.copy(cam);
  }
}

class Pass {
  constructor(frag, uniforms = {}, opts = {}) {
    this.mat = material({ vert: VERT_SCREEN, frag, uniforms, depthTest: false, depthWrite: false, ...opts });
    this.mesh = new THREE.Mesh(Pass.quad, this.mat); this.mesh.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.u = this.mat.uniforms;
  }
  draw(r, target) { r.setRenderTarget(target); r.render(this.scene, Pass.cam); }
}
Pass.quad = new THREE.PlaneGeometry(2, 2);
Pass.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export { Pass };

export class Pipeline {
  constructor(canvas) {
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
    caps.early = !!r.getContext().getExtension('EXT_conservative_depth');
    r.autoClear = false; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.info.autoReset = false;
    this.camera = new THREE.PerspectiveCamera(20, 16 / 9, 0.04, 6000);
    this.scenes = { back: new THREE.Scene(), main: new THREE.Scene(), vol: new THREE.Scene(), volSharp: new THREE.Scene(), glow: new THREE.Scene() };
    for (const s of Object.values(this.scenes)) s.matrixWorldAutoUpdate = true;
    this.pre = [];                                     // passes to draw before the frame (the black holes' sky)
    this.shadow = new Shadow();
    this.look = { exposure: 1, bloom: 0.06, contrast: 1.12, sat: 1.12, dof: 0, focus: CAM_DIST, vignette: 0.35, tint: new THREE.Vector3(1, 1, 1), lift: 0 };
    this.scale = 1; this.show = 1; this.words = null; // show: how much of the height is on screen, from the bottom. words: where text sits, if not in the usual corners
    const gl = r.getContext(); this.samples = LITE ? Math.max(0, ...[...gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) ?? []].filter(n => n <= 4)) : 4; caps.msaa = this.samples > 1;
    this.makePasses();
    this.makeNoise();
  }

  resize(w, h, dpr) {
    this.w = Math.max(2, Math.round(w * dpr * this.scale)); this.h = Math.max(2, Math.round(h * dpr * this.scale));
    this.renderer.setPixelRatio(1); this.renderer.setSize(this.w, this.h, false);
    for (const t of this.targets ?? []) t.dispose();
    const T = (x, y, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, x | 0), Math.max(1, y | 0), { ...HF, ...o });
    const depth = new THREE.DepthTexture(this.w, this.h, THREE.UnsignedIntType);
    this.main = T(this.w, this.h, { depthBuffer: true, samples: this.samples, depthTexture: depth });
    this.hdrA = T(this.w, this.h); this.hdrB = T(this.w, this.h); this.hdrC = T(this.w, this.h);
    this.volHalf = T(this.w / pick(2, 3), this.h / pick(2, 3)); this.volFull = T(this.w * pick(1, 0.7), this.h * pick(1, 0.7)); // soft gas at half size; photographs at full. Less on phones
    this.dofA = T(this.w / 2, this.h / 2); this.dofB = T(this.w / 2, this.h / 2);
    this.mips = Array.from({ length: BLOOM_MIPS }, (_, i) => T(this.w >> (i + 1), this.h >> (i + 1)));
    this.ups = Array.from({ length: BLOOM_MIPS - 1 }, (_, i) => T(this.w >> (i + 1), this.h >> (i + 1)));
    this.targets = [this.main, this.hdrA, this.hdrB, this.hdrC, this.volHalf, this.volFull, this.dofA, this.dofB, ...this.mips, ...this.ups];
    if (this.show < 1) for (const t of this.targets) { t.scissorTest = true; t.scissor.set(0, 0, t.width, Math.min(t.height, Math.ceil(t.height * (this.show + 0.04)))); }
    U.uDepth.value = depth; U.uRes.value.set(this.w, this.h); U.uPx.value = 1 / this.w; U.uPxr.value = this.w / 1920; U.uAspect.value = this.w / this.h;
    this.camera.aspect = this.w / this.h;
    this.camera.fov = 2 * Math.atan(Math.tan(HFOV / 2) / this.camera.aspect) * 180 / Math.PI; // the width is always 1
    this.camera.updateProjectionMatrix();
  }

  makePasses() {
    const near = this.camera.near.toFixed(4), far = this.camera.far.toFixed(1);
    this.depthLib = `uniform sampler2D uDepth; float linZ(vec2 uv){ float d=textureLod(uDepth,uv,0.).r; return ${near}*${far}/(${far}-d*(${far}-${near})); }`;
    this.copy = new Pass(`uniform sampler2D tA; varying vec2 vUv; void main(){ gl_FragColor=texture2D(tA,vUv); }`, { tA: { value: null } });
    this.over = new Pass(`uniform sampler2D tA,tV; uniform float uHasV,uSoft; varying vec2 vUv; void main(){ vec4 a=texture2D(tA,vUv);
      if(uHasV>.5){ vec4 v=texture2D(tV,vUv)*4.; vec2 o=vec2(uSoft)/uRes; for(int i=0;i<4;i++){ vec2 d=vec2(i&1,i>>1)*2.-1.; v+=texture2D(tV,vUv+d*o)*1.6+texture2D(tV,vUv+vec2(d.x*float(i<2),d.x*float(i>1))*o*1.7)*1.4; } v/=16.; a.rgb=a.rgb*(1.-sat(v.a))+v.rgb; } gl_FragColor=vec4(min(a.rgb,vec3(6e4)),1.); }`, { tA: { value: null }, tV: { value: null }, uHasV: { value: 0 }, uSoft: { value: 2.2 } });
    this.down = new Pass(`uniform sampler2D tA; uniform vec2 uT; uniform float uFirst; varying vec2 vUv;
      vec3 s(vec2 o){ return texture2D(tA,vUv+o*uT).rgb; }
      float kw(vec3 c){ return uFirst>.5?1./(1.+max(c.r,max(c.g,c.b))*.25):1.; }
      void main(){ vec3 a=s(vec2(-1,-1)),b=s(vec2(1,-1)),c=s(vec2(-1,1)),d=s(vec2(1,1)),e=s(vec2(-2,-2)),f=s(vec2(0,-2)),g=s(vec2(2,-2)),h=s(vec2(-2,0)),i=s(vec2(0)),j=s(vec2(2,0)),k=s(vec2(-2,2)),l=s(vec2(0,2)),m=s(vec2(2,2));
        vec3 q0=(a+b+c+d)*.25,q1=(e+f+h+i)*.25,q2=(f+g+i+j)*.25,q3=(h+i+k+l)*.25,q4=(i+j+l+m)*.25;
        float w0=kw(q0)*.5,w1=kw(q1)*.125,w2=kw(q2)*.125,w3=kw(q3)*.125,w4=kw(q4)*.125;
        gl_FragColor=vec4((q0*w0+q1*w1+q2*w2+q3*w3+q4*w4)/(w0+w1+w2+w3+w4),1.); }`,
      { tA: { value: null }, uT: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.up = new Pass(`uniform sampler2D tA,tB; uniform vec2 uT; uniform float uMix; varying vec2 vUv;
      void main(){ vec3 s=vec3(0); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) s+=texture2D(tA,vUv+vec2(x,y)*uT).rgb*float((2-abs(x))*(2-abs(y)))/16.;
        gl_FragColor=vec4(mix(texture2D(tB,vUv).rgb,s,uMix),1.); }`,
      { tA: { value: null }, tB: { value: null }, uT: { value: new THREE.Vector2() }, uMix: { value: 0.5 } });
    // Depth of field: signed blur radius in alpha, then a golden-angle gather at half resolution
    this.coc = new Pass(this.depthLib + `uniform sampler2D tA; uniform float uDof,uFocus; varying vec2 vUv;
      void main(){ float z=linZ(vUv); float c=uDof*(z-uFocus)/z; gl_FragColor=vec4(min(texture2D(tA,vUv).rgb,vec3(80.)),clamp(c,-.024,.024)); }`, { tA: { value: null }, uDof: { value: 0 }, uFocus: { value: CAM_DIST } });
    this.gather = new Pass(`uniform sampler2D tA; varying vec2 vUv;
      void main(){ vec4 c0=texture2D(tA,vUv); vec3 s=c0.rgb; float w=1.,j=ign(gl_FragCoord.xy)*6.283; float cc=c0.a,ac=abs(c0.a);
        const float N=${pick(56, 18)}.; float R=.024; float ca=0.;
        for(float i=0.;i<N;i++){ float r=sqrt((i+.5)/N)*R,a=i*2.39996+j; vec4 t=texture2D(tA,vUv+vec2(cos(a),sin(a)*uAspect)*r);
          float sc=abs(t.a); if(t.a>cc) sc=min(sc,ac*1.6);            // things behind never bleed over what is in focus
          float m=smoothstep(r-.0012,r+.0012,sc); s+=mix(s/w,t.rgb,m); w+=1.; ca=max(ca,t.a<0.?m*sc:0.); }
        gl_FragColor=vec4(s/w,max(ac,ca)); }`, { tA: { value: null } });
    this.dofMix = new Pass(`uniform sampler2D tA,tB; varying vec2 vUv; void main(){ vec4 b=texture2D(tB,vUv); vec3 a=texture2D(tA,vUv).rgb;
      gl_FragColor=vec4(mix(a,b.rgb,smoothstep(.0006,.0022,b.a)),1.); }`, { tA: { value: null }, tB: { value: null } });
    this.final = new Pass(`uniform sampler2D tA,tB; uniform float uExp,uBloom,uCon,uSat,uVig,uLift; uniform vec3 uTint; varying vec2 vUv;
      vec3 agx(vec3 v){ const mat3 m=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
        v=clamp((log2(max(m*v,1e-10))+12.47393)/16.5,0.,1.); vec3 x2=v*v,x4=x2*x2;
        return 15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232; }
      vec3 agxOut(vec3 v){ const mat3 m=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116); return m*v; }
      void main(){ vec2 p=vUv-.5; vec3 c=texture2D(tA,vUv).rgb; vec3 b=texture2D(tB,vUv).rgb;
        c=mix(c,b,uBloom)+b*uBloom*.25; c*=uExp*uTint;
        float r2=dot(p*vec2(1.,1./uAspect*1.2),p*vec2(1.,1./uAspect*1.2)); c*=1.-uVig*smoothstep(.02,.42,r2);
        c=agx(max(c,0.)); float l=dot(c,vec3(.2126,.7152,.0722)); c=pow(max(c,0.),vec3(uCon)); c=l+uSat*(c-l); c=agxOut(c);
        c=c+uLift*(1.-c);
        float g=hash12(gl_FragCoord.xy+fract(uTime*3.7)*vec2(531.,317.))+hash12(gl_FragCoord.yx+fract(uTime*2.9)*vec2(213.,711.))-1.;
        c+=g*(.011+.012*(1.-l)*l*4.*.5);
        gl_FragColor=vec4(c,1.); }`,
      { tA: { value: null }, tB: { value: null }, uExp: { value: 1 }, uBloom: { value: 0 }, uCon: { value: 1 }, uSat: { value: 1 }, uVig: { value: 0 }, uLift: { value: 0 }, uTint: { value: new THREE.Vector3(1, 1, 1) } });
  }

  /** Tiling 3D noise, baked on the GPU once at start. */
  makeNoise() {
    const N = pick(128, 96), rt = new THREE.WebGL3DRenderTarget(N, N, N, { format: THREE.RGBAFormat, type: THREE.HalfFloatType, depthBuffer: false });
    Object.assign(rt.texture, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    const p = new Pass(`uniform float uZ; varying vec2 vUv;
      vec3 hh(vec3 p,float n,float s){ return hash33(mod(p,n)+s); }
      float pn(vec3 p,float n,float s){ p*=n; vec3 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.); float r=0.;
        for(int k=0;k<8;k++){ vec3 o=vec3(k&1,(k>>1)&1,(k>>2)&1); vec3 w=mix(1.-u,u,o); r+=w.x*w.y*w.z*dot(normalize(hh(i+o,n,s)*2.-1.+1e-4),f-o); } return r; }
      float wn(vec3 p,float n,float s){ p*=n; vec3 i=floor(p),f=fract(p); float d=9.; for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){ vec3 o=vec3(x,y,z),r=o+hh(i+o,n,s)-f; d=min(d,dot(r,r)); } return sqrt(d); }
      void main(){ vec3 p=vec3(vUv,uZ);
        float a=pn(p,4.,1.)+.5*pn(p,8.,2.)+.25*pn(p,16.,3.)+.125*pn(p,32.,4.);
        float b=pn(p,5.,11.)+.5*pn(p,10.,12.)+.25*pn(p,20.,13.)+.125*pn(p,40.,14.);
        float w=wn(p,5.,21.)*.625+wn(p,10.,22.)*.25+wn(p,20.,23.)*.125;
        gl_FragColor=vec4(sat(a*.62+.5),sat(w),sat(b*.62+.5),sat(wn(p,16.,31.))); }`, { uZ: { value: 0 } });
    const r = this.renderer;
    for (let z = 0; z < N; z++) { p.u.uZ.value = (z + 0.5) / N; r.setRenderTarget(rt, z); r.render(p.scene, Pass.cam); }
    r.setRenderTarget(null);
    const gl = r.getContext(); // three only builds mipmaps for whole-target renders, so do it once by hand
    gl.bindTexture(gl.TEXTURE_3D, r.properties.get(rt.texture).__webglTexture); gl.generateMipmap(gl.TEXTURE_3D);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAX_LEVEL, Math.floor(Math.log2(N))); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.bindTexture(gl.TEXTURE_3D, null); r.state.reset();
    U.uNoise.value = rt.texture;
  }

  setPose(pose) {
    const [, , back] = pose.B, c = this.camera;
    c.position.set(back[0] * CAM_DIST, back[1] * CAM_DIST, back[2] * CAM_DIST); c.quaternion.set(...pose.q); c.updateMatrixWorld();
    U.uCam.value.copy(c.position); U.uL.value = pose.L; U.uW.value = pose.W; U.uFilm.value = pose.t;
  }

  render(target = null) {
    const r = this.renderer, k = this.look, cam = this.camera, { back, main, vol, volSharp, glow } = this.scenes;
    r.info.reset();
    this.shadow.render(r, main); for (const f of this.pre) f(r);
    r.setRenderTarget(this.main); r.setClearColor(0x000000, 1); r.clear(true, true, false);
    r.render(back, cam); r.render(main, cam);
    const any = s => s.children.some(o => o.visible);
    const layers = []; r.setClearColor(0x000000, 0); // soft gas at half size, then photographs at full size in front of it
    for (const [scene, rt, soft] of [[vol, this.volHalf, pick(2.2, 2.8)], [volSharp, this.volFull, pick(0.8, 1)]]) if (any(scene)) { r.setRenderTarget(rt); r.clear(true, false, false); r.render(scene, cam); layers.push([rt, soft]); }
    let lit = this.main; // depth of field first: gas and glow have no depth of their own to blur by
    if (k.dof > 1e-4) {
      this.coc.u.tA.value = lit.texture; this.coc.u.uDof.value = k.dof; this.coc.u.uFocus.value = k.focus; this.coc.draw(r, this.dofA);
      this.gather.u.tA.value = this.dofA.texture; this.gather.draw(r, this.dofB);
      this.dofMix.u.tA.value = lit.texture; this.dofMix.u.tB.value = this.dofB.texture; this.dofMix.draw(r, this.hdrB); lit = this.hdrB;
    }
    if (layers.length === 2) { const o = this.over.u; o.tA.value = lit.texture; o.tV.value = layers[0][0].texture; o.uSoft.value = layers[0][1]; o.uHasV.value = 1; const to = lit === this.hdrB ? this.hdrC : this.hdrB; this.over.draw(r, to); lit = to; layers.shift(); }
    this.over.u.tA.value = lit.texture; this.over.u.uHasV.value = layers.length; if (layers.length) { this.over.u.tV.value = layers[0][0].texture; this.over.u.uSoft.value = layers[0][1]; }
    this.over.draw(r, this.hdrA);
    if (any(glow)) { r.setRenderTarget(this.hdrA); r.render(glow, cam); }
    const src = this.hdrA;
    let t = src;
    for (let i = 0; i < BLOOM_MIPS; i++) { const d = this.down.u; d.tA.value = t.texture; d.uT.value.set(1 / t.width, 1 / t.height); d.uFirst.value = +(i === 0); this.down.draw(r, this.mips[i]); t = this.mips[i]; }
    for (let i = BLOOM_MIPS - 2; i >= 0; i--) { const u = this.up.u; u.tA.value = t.texture; u.tB.value = this.mips[i].texture; u.uT.value.set(1 / t.width, 1 / t.height); u.uMix.value = 0.62; this.up.draw(r, this.ups[i]); t = this.ups[i]; }
    const f = this.final.u; f.tA.value = src.texture; f.tB.value = t.texture;
    f.uExp.value = k.exposure; f.uBloom.value = k.bloom; f.uCon.value = k.contrast; f.uSat.value = k.sat; f.uVig.value = k.vignette; f.uLift.value = k.lift; f.uTint.value.copy(k.tint);
    this.final.draw(r, target);
  }
  /** How bright the picture is behind the two blocks of text, 0 to 1. Read back without stalling, so a few frames late. */
  glare(now) {
    const g = this.probe ??= { pass: new Pass(`uniform sampler2D tA; uniform float uExp; uniform vec4 uBL,uBR; varying vec2 vUv; void main(){ vec4 b=vUv.x<.5?uBL:uBR; float s=0.; for(int j=0;j<5;j++)for(int i=0;i<5;i++){ vec3 c=max(texture2D(tA,mix(b.xy,b.zw,(vec2(i,j)+.5)/5.)).rgb,0.)*uExp; float l=dot(c,vec3(.25,.6,.15)); s+=l/(l+.55); } gl_FragColor=vec4(s/25.); }`, { tA: { value: null }, uExp: { value: 1 }, uBL: { value: new THREE.Vector4() }, uBR: { value: new THREE.Vector4() } }), rt: new THREE.WebGLRenderTarget(2, 1, { depthBuffer: false }), px: new Uint8Array(8), out: [0, 0], busy: false };
    if (g.busy) return g.out;
    const [bl, br] = this.words ?? [[0.02, 0.06, 0.25, 0.44], [0.76, 0.05, 0.97, 0.17]]; g.pass.u.uBL.value.set(...bl); g.pass.u.uBR.value.set(...br);
    g.pass.u.tA.value = this.mips[3].texture; g.pass.u.uExp.value = this.look.exposure; g.pass.draw(this.renderer, g.rt); this.renderer.setRenderTarget(null);
    const take = () => { g.out = [g.px[0] / 255, g.px[4] / 255]; g.busy = false; };
    if (now) { this.renderer.readRenderTargetPixels(g.rt, 0, 0, 2, 1, g.px); take(); } else { g.busy = true; this.renderer.readRenderTargetPixelsAsync(g.rt, 0, 0, 2, 1, g.px).then(take, take); }
    return g.out;
  }
}

/** Draw `frag` once into a mip-mapped texture, in tiles so no single draw stalls the GPU. */
export function bake(r, w, h, frag, { type = THREE.UnsignedByteType, format = THREE.RGBAFormat, uniforms = {}, wrap = THREE.RepeatWrapping, tiles = 4, read = null } = {}) {
  const rt = new THREE.WebGLRenderTarget(w, h, { type, format, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: wrap, wrapT: wrap, anisotropy: 8 });
  const p = new Pass('varying vec2 vUv;\n' + frag, uniforms); rt.scissorTest = true;
  for (let j = 0; j < tiles; j++) for (let i = 0; i < tiles; i++) { if (i === tiles - 1 && j === tiles - 1) rt.texture.generateMipmaps = true; rt.scissor.set(Math.floor(i * w / tiles), Math.floor(j * h / tiles), Math.ceil(w / tiles), Math.ceil(h / tiles)); p.draw(r, rt); r.getContext().flush(); }
  if (read) r.readRenderTargetPixels(rt, 0, 0, w, h, read);
  r.setRenderTarget(null); p.mat.dispose(); return rt.texture;
}
