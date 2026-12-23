// Black holes: light paths traced through curved space, so the sky behind each one is really bent.
import * as THREE from '../../vendor/three.module.js';
import { material, U, Pass } from '../render/pipeline.js';
import { VERT_SCREEN } from '../render/glsl.js';
import { RAY, B } from './back.js';
import { sizeRing } from './quantum.js';
import { CAM_DIST, smooth } from '../engine.js';
import { pick } from '../quality.js';

const V = (...a) => new THREE.Vector3(...a), WIDE = 2.1;

export async function build(ctx) {
  const { world, pipe, J, ui } = ctx; let want = null; const quads = [], sky = { value: null };
  // The sky the hole will bend: the same stars, seen through a lens twice as wide
  const cam = pipe.camera.clone(), save = new THREE.Matrix3(); let rt;
  pipe.pre.push(r => {
    if (!want) return; const w = Math.min(4096, Math.round(pipe.w * pick(2, 1.2))), h = Math.round(w * pipe.h / pipe.w); if (!rt || rt.width !== w || rt.height !== h) { rt?.dispose(); rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false }); sky.value = rt.texture; }
    save.copy(B.uBasis.value); const e = B.uBasis.value.elements; for (let i = 0; i < 6; i++) e[i] *= WIDE; const px = U.uPx.value; U.uPx.value = 1 / w;
    cam.copy(pipe.camera); cam.fov = 2 * Math.atan(Math.tan(pipe.camera.fov * Math.PI / 360) * WIDE) * 180 / Math.PI; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    r.setRenderTarget(rt); r.setClearColor(0, 1); r.clear(true, false, false); const on = quads.filter(q => q.visible); on.forEach(q => { q.visible = false; }); r.render(pipe.scenes.back, cam); on.forEach(q => { q.visible = true; }); B.uBasis.value.copy(save); U.uPx.value = px; want = null;
  });
  const hole = (id, { incl, roll, jet = 0, cols, gain, size = 1.5 }) => {
    const S = J.byId[id], Bs = J.pose(S.t).B, D = Math.PI / 180, right = V(...Bs[0]), up = V(...Bs[1]), back = V(...Bs[2]);
    const side = right.clone().multiplyScalar(Math.cos(roll * D)).addScaledVector(up, Math.sin(roll * D)), ax = back.clone().multiplyScalar(Math.cos(incl * D)).addScaledVector(side, Math.sin(incl * D)).normalize();
    const e1 = V().crossVectors(up, ax).normalize(), e2 = V().crossVectors(ax, e1), u = { ...B, tB: sky, uC: { value: V() }, uRs: { value: 1 }, uAx: { value: ax }, uE1: { value: e1 }, uE2: { value: e2 }, uVis: { value: 1 }, uGlow: { value: 1 } };
    const q = new THREE.Mesh(Pass.quad, material({ vert: VERT_SCREEN, lib: RAY, uniforms: u, transparent: true, depthTest: false, depthWrite: false,
      frag: /* glsl */`varying vec2 vUv; uniform sampler2D tB; uniform vec3 uC,uAx,uE1,uE2; uniform float uRs,uVis,uGlow;
      vec3 skyAt(vec3 d){ vec3 c=vec3(dot(d,normalize(uBasis[0])),dot(d,normalize(uBasis[1])),-dot(d,uBasis[2])); if(c.z<.05) return vec3(.0015,.0016,.002); vec2 uv=c.xy/c.z*${(CAM_DIST / WIDE).toFixed(5)}*vec2(1.,uAspect)+.5; vec2 e=min(uv,1.-uv); return mix(vec3(.0015,.0016,.002),textureLod(tB,uv,0.).rgb,smoothstep(0.,.04,min(e.x,e.y))); }
      float gas(vec3 k,float ph){ float r=length(k.xy),a=-ph*.55*pow(max(r,1.4),-1.5)*6.283; float c=cos(a),s=sin(a); k.xy=mat2(c,s,-s,c)*k.xy; vec4 t=tn(vec3(k.xy*.115,k.z*.16+ph*.01)),t2=tn(vec3(k.xy*.33,k.z*.4+.5)); return smoothstep(.30,.78,t.r*.62+t2.b*.38); }
      void main(){ vec3 rd=ray(vUv),o=(uCam-uC)/uRs; float tc=-dot(o,rd); vec3 cp=o+rd*tc; float b=length(cp); const float R=17.; if(b>R) discard; // units of the horizon's radius
        float th=sqrt(R*R-b*b); vec3 p=o+rd*max(tc-th,0.),v=rd; float h2=dot(cross(p,v),cross(p,v)),j=ignT(gl_FragCoord.xy),T=1.; vec3 acc=vec3(0); bool in_=false; float tt=uTime*.32,f1=fract(tt/9.),f2=fract(tt/9.+.5);
        for(int i=0;i<${pick(170, 92)};i++){ float r2=dot(p,p),r=sqrt(r2); if(r<1.01){ in_=true; break; } if(r>R+.2&&dot(p,v)>0.) break;
          float dt=clamp((r-.96)*${pick('.125', '.23')},${pick('.018', '.032')},r>7.5?${pick('1.6', '2.8')}:${pick('.42', '.72')}); if(i==0) dt*=j; v-=.75*h2*p/(r2*r2*r)*dt; p+=v*dt; r2=dot(p,p); r=sqrt(r2); v-=.75*h2*p/(r2*r2*r)*dt; // photon orbit in the Schwarzschild metric
          float z=dot(p,uAx); vec3 k=vec3(dot(p,uE1),dot(p,uE2),z); float ro=length(k.xy);
          if(r<8.&&r>1.05){ float H=.26*ro+.08; float dz=exp(-.5*z*z/(H*H)); if(dz>.01){ float g=mix(gas(k,f1*9.),gas(k,f2*9.),abs(f1*2.-1.)); float den=dz*smoothstep(1.25,2.3,ro)*exp(-max(ro-2.5,0.)*${(1 / size).toFixed(3)})*smoothstep(6.6,3.4,ro)*(.10+1.35*g*g);
              vec3 bv=normalize(cross(uAx,p))*min(sqrt(.5/max(r-1.,.7)),.72); float be=dot(bv,bv),D=sqrt(1.-be)/(1.+dot(bv,v)/length(v)),gr=D*sqrt(max(1.-1./r,.02)); float I=den*pow(gr,3.4);
              vec3 cc=mix(${cols[0]},${cols[1]},sat(gr*.75-.25+.35*g)); acc+=T*cc*I*dt*uGlow*${gain.toFixed(2)}; T*=exp(-den*dt*.22); } }
          ${jet ? `{ float az=abs(z); if(az>.9){ float w=.62*pow(az,.62)+.12,e=(ro-w*.86)/(w*.24+.05); float s=exp(-e*e); float n=tn(vec3(k.xy*.16,az*.07-uTime*.02)).r,n2=tn(vec3(k.xy*.42,az*.16-uTime*.05)).b; float bm=z>0.?1.:.05; acc+=T*vec3(.42,.58,1.)*s*(.25+1.5*n*n2)*bm*pow(az,-1.05)*smoothstep(.9,2.2,az)*smoothstep(16.5,11.,r)*dt*.20; } }` : ''}
        }
        vec3 dir=normalize(mix(normalize(v),rd,smoothstep(8.5,15.,b))); vec3 c=acc+(in_?vec3(0):skyAt(dir)*T); float a=smoothstep(16.5,13.5,b)*uVis; gl_FragColor=vec4(c,a); }` }));
    q.renderOrder = 10; quads.push(q); // last thing in the sky: everything nearer is drawn over it
    world.add(id, q, { scene: 'back', min: 0.0035, max: 5, radius: 8.2, update: s => { u.uC.value.copy(q.position); u.uRs.value = s.frac / 2; u.uVis.value = smooth(0.0035, 0.012, s.frac); u.uGlow.value = 1 - smooth(0.22, 0.8, s.frac); want = id; } });
    sizeRing(world, id, { col: [1, 0.82, 0.6], lo: 0.05, hi: 0.8, gain: 0.75, label: (s, a) => ui.labels.push({ p: s.p, dx: 0, dy: 0, text: 'event horizon', a: a * 0.85, align: 'center', size: 0.92, col: '255,226,190' }) });
  };
  ctx.onFrame.push(pose => { const H = U.uHole.value; H.w = 0; for (const id of ['sgra', 'm87bh']) { const f = J.byId[id].size / pose.W; if (f < 0.0035 || f > 3) continue; const p = J.project(J.toFrame(J.place(id, pose.L), pose)); if (!p.behind) H.set(p.x + 0.5, p.y * U.uAspect.value + 0.5, f * 1.299, 1); } });
  hole('sgra', { incl: 34, roll: 78, cols: ['vec3(1.,.17,.02)', 'vec3(1.,.66,.30)'], gain: 1.7, size: 1.05 });
  hole('m87bh', { incl: 19, roll: 24, cols: ['vec3(1.,.13,.015)', 'vec3(1.,.56,.20)'], gain: 1.9, size: 0.95 });
}
