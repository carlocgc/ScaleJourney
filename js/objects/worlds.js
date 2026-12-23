// Planets, stars and their orbits: from Ceres to the edge of the Oort cloud.
import * as THREE from '../../vendor/three.module.js';
import { surface, dress } from '../render/mesh.js';
import { ribbon, points, volume, blackbody } from '../render/kit.js';
import { billboard, rng } from './quantum.js';
import * as A from '../astro.js';
import { smooth } from '../engine.js';
import { pick } from '../quality.js';

const V = (...a) => new THREE.Vector3(...a), M4 = () => new THREE.Matrix4(), f3 = a => `vec3(${a.map(v => v.toFixed(4)).join(',')})`;
const NB = /* glsl */`vec3 nb(vec3 n,vec3 q,float k,float e){ vec3 g=vec3(tn(q+vec3(e,0,0)).r,tn(q+vec3(0,e,0)).r,tn(q+vec3(0,0,e)).r)-tn(q).r; g/=e; return normalize(n-k*(g-dot(g,n)*n)); }`;
// tangent frame of a globe: E east, U north, N out
const GLOBE = { vertHead: 'varying vec3 vAx;', vertBody: 'vAx=mat3(m)*vec3(0,1,0);', head: `varying vec3 vAx; ${NB}` };
const FRAME = 'vec3 N=normalize(vN),E=normalize(cross(normalize(vAx),N)+1e-6),Un=cross(N,E); float g0=dot(N,uKeyDir);';

export async function build(ctx) {
  const { world, J, ui } = ctx, T = (n, o) => world.tex(`tex/${n}.webp`, { repeat: true, ...o }), globe = (sx = pick(192, 96), sy = pick(120, 64), flat = 1) => { const g = new THREE.SphereGeometry(0.5, sx, sy); if (flat !== 1) g.scale(1, flat, 1), g.computeVertexNormals(); return dress(g); };
  /** Fixed world orientation: longitude `lon` faces the camera at the object's stop, its pole tipped `tip` toward us and rolled `roll`. */
  const aim = (node, id, lon = 0, tip = 0, roll = 0) => { const s = J.byId[id], B = J.pose(s.t).B, D = Math.PI / 180; const m = M4().makeBasis(V(...B[0]), V(...B[1]), V(...B[2])).multiply(M4().makeRotationZ(-roll * D)).multiply(M4().makeRotationX(tip * D)).multiply(M4().makeRotationY((-90 - lon) * D)); node.quaternion.setFromRotationMatrix(m); return node; };

  // ---- small bodies with real maps
  const rock = (id, tex, nrm, { alb, k, lon, tip = 6, roll = 0, tint = [1, 1, 1] }) => { const u = { tA: { value: T(tex) }, tN: { value: T(nrm, { srgb: false }) } };
    const m = new THREE.Mesh(globe(), surface({ ...GLOBE, uniforms: u, head: `${GLOBE.head} uniform sampler2D tA,tN;`, body: `${FRAME} vec3 a=texture(tA,vUv).rgb*${f3(tint)}*${alb.toFixed(2)}; vec3 b=texture(tN,vUv).xyz*2.-1.; float fz=smoothstep(.0012,.0003,fwidth(vUv.y)); n=normalize(E*b.x*${k.toFixed(2)}+Un*b.y*${k.toFixed(2)}+N*b.z); n=normalize(mix(n,nb(n,l*37.,.012,.01),fz)); a*=1.+.35*fz*(tn(l*61.).r-.5);
      float mu0=sat(dot(n,uKeyDir)),mu=clamp(dot(N,v),.03,1.); // dust scatters light back the way it came: the full disc is flat, not shaded like a ball
      s.alb=vec3(0); s.f0=0.; glow=a*uKeyCol*1.35*mu0/(mu0+mu+.02)*smoothstep(-.02,.08,g0)+a*vec3(.004,.005,.008);` }));
    world.add(id, aim(m, id, lon, tip, roll), { min: 0.0012, max: 60, radius: 0.6 }); return m; };
  rock('ceres', 'ceres', 'ceres_n', { alb: 1.25, k: 1.6, lon: -100, tip: 14, roll: 4, tint: [1, 0.97, 0.93] });
  rock('moon', 'moon', 'moon_n', { alb: 0.84, k: 1.5, lon: -8, tip: 5, roll: 12 });

  // ---- gas planets: the light falls off through deep, clear air
  const gas = (id, body, o = {}) => { const m = new THREE.Mesh(globe(224, 144, o.flat ?? 1), surface({ ...GLOBE, uniforms: o.uniforms, head: GLOBE.head + (o.head ?? ''), body: `${FRAME} vec3 a=vec3(0); ${body} float mu0=sat(dot(n,uKeyDir)),mu=clamp(dot(N,v),.02,1.); float lt=pow(mu0,.92)*pow(mu,-.08)*mix(.62,1.,pow(mu,.45))*smoothstep(-.05,.12,g0); s.alb=vec3(0); s.f0=0.; vec3 shd=vec3(1); ${o.shade ?? ''} glow=a*uKeyCol*lt*shd+${o.rim ?? 'vec3(0)'}*pow(1.-mu,3.)*uKeyCol*sat(g0+.25)*.35;` })); return m; };
  world.add('neptune', aim(gas('neptune', /* glsl */`float la=asin(clamp(normalize(l).y,-1.,1.)),lo=atan(l.z,l.x); vec3 q=normalize(l); float dr=uTime*.0012*(1.-1.6*pow(cos(la),2.)); float cs=cos(dr),sn=sin(dr); vec3 r=vec3(q.x*cs-q.z*sn,q.y,q.x*sn+q.z*cs);
      vec3 w=r*vec3(.55,2.4,.55); w+=(vec3(tn(w*.6).r,tn(w*.6+.3).b*.35,tn(w*.6+.7).r)-.5)*.35; float b1=tn(vec3(.3,q.y*1.35,.6)).r,b2=tn(vec3(.7,q.y*3.7,.1)).b,st=tn(w*vec3(1.,3.,1.)).r,fn=tn(w*vec3(3.,11.,3.)).b;
      a=mix(vec3(.125,.300,.520),vec3(.245,.470,.620),smoothstep(.28,.72,b1*.55+b2*.25+st*.2)); a*=.90+.20*fn*.6+.10*st; a=mix(a,vec3(.075,.205,.430),smoothstep(-.70,-1.25,la)*.55);
      vec3 sp=normalize(vec3(cos(-.36)*cos(1.92),sin(-.36),cos(-.36)*sin(1.92))); vec2 e=vec2(dot(r,normalize(cross(vec3(0,1,0),sp))),r.y-sp.y); float sd=length(e*vec2(1.,2.0))+.045*(st-.5); float dk=smoothstep(.215,.135,sd)*step(0.,dot(r,sp)); a=mix(a,vec3(.050,.125,.300),dk*.75); // a dark vortex like Voyager's
      float cl=smoothstep(.60,.80,tn(vec3(r.x*1.1,q.y*13.,r.z*1.1)+.21).r)*smoothstep(.45,.62,tn(r*vec3(.8,2.5,.8)+.6).b)*(exp(-pow((la+.72)/.16,2.))+.8*exp(-pow((la-.55)/.10,2.)));
      float rimc=smoothstep(.05,.0,abs(sd-.235))*step(e.y,0.)*step(0.,dot(r,sp))*smoothstep(.35,.6,tn(vec3(r.xz*2.,q.y*9.)).r); cl=max(cl,rimc*.9); a=mix(a,vec3(.86,.92,.96),sat(cl)*.85); n=normalize(N+Un*(st-.5)*.03);`, { rim: 'vec3(.20,.42,.75)', flat: 0.983 }), 'neptune', 0, -18, 20), { min: 0.0012, max: 60, radius: 0.6 });
  const jt = { tA: { value: T('jupiter') } };
  world.add('jupiter', aim(gas('jupiter', /* glsl */`float la=(vUv.y-.5)*PI; vec3 q=normalize(l); vec2 fl=(vec2(tn(q*vec3(1.6,7.,1.6)+uTime*.0009).r,tn(q*vec3(1.6,7.,1.6)+.4-uTime*.0007).b)-.5)*vec2(.006,.0016); a=texture(tA,vUv+fl).rgb; a=mix(vec3(dot(a,vec3(.3,.5,.2))),a,1.02); a*=a*1.05+.12; float fz=smoothstep(.0008,.0002,fwidth(vUv.y)); a*=1.+fz*.35*(tn(q*vec3(9.,38.,9.)+vec3(fl*40.,0.)).r-.5); a*=1.22; n=N;`, { uniforms: jt, head: 'uniform sampler2D tA;', rim: 'vec3(.45,.36,.28)', flat: 0.9351 }), 'jupiter', 128, 5, 8), { min: 0.0012, max: 60, radius: 0.6 });

  // ---- Saturn: globe and rings share one light, so each throws its shadow on the other
  const RI = 74500 / 273560, RO = 0.5, BR = 60268 / 273560, PF = 0.902, su = { tA: { value: T('saturn') }, tR: { value: T('saturn_ring', { srgb: false }) }, uAxS: { value: V() } }, sat = new THREE.Group();
  const RING = `uniform sampler2D tR; uniform vec3 uAxS; vec4 ringAt(float r){ return texture(tR,vec2((r-${RI.toFixed(5)})/${(RO - RI).toFixed(5)},.5))*step(${RI.toFixed(5)},r)*step(r,${RO.toFixed(5)}); }`;
  const sb = gas('saturnrings', 'a=texture(tA,vUv).rgb; a=mix(vec3(dot(a,vec3(.33))),a,1.25); a*=a*.95+.10; a*=1.30; a*=1.+.05*(tn(vec3(.2,l.y*160.,.4)).r-.5)*smoothstep(.003,.0006,fwidth(vUv.y)); n=N;', { uniforms: su, head: `uniform sampler2D tA; ${RING}`, flat: PF, rim: 'vec3(.42,.36,.26)',
    shade: `{ vec3 ax=normalize(vAx); float h=dot(N,ax)*${(BR * PF).toFixed(5)}; float sl=dot(uKeyDir,ax); float t=-h/sl; if(t>0.){ vec3 c0=N*${BR.toFixed(5)}; c0+=ax*(h-dot(c0,ax)); vec3 x=c0+uKeyDir*t; float a0=ringAt(length(x)).a; shd=vec3(1.-a0*.86); } }` });
  sb.scale.setScalar(BR * 2); sat.add(sb);
  const rg = new THREE.RingGeometry(RI, RO, 360, 6); rg.rotateX(-Math.PI / 2); dress(rg);
  const rm = new THREE.Mesh(rg, surface({ vertHead: 'varying vec3 vAx;', vertBody: 'vAx=mat3(m)*vec3(0,1,0);', uniforms: su, head: `varying vec3 vAx; ${RING}`, side: THREE.DoubleSide, transparent: true, depthWrite: false, cast: false, body: /* glsl */`float r=length(l.xz); vec4 k=ringAt(r); vec3 ax=normalize(vAx); float fr=fwidth(r); k.a*=1.+.10*(tn(vec3(r*90.,.3,.7)).r-.5)*smoothstep(.002,.0005,fr); alpha=sat(k.a); vec3 X=vP-vC0; X/=length(vAx);
      float b=dot(X,uKeyDir); vec3 q=X-uKeyDir*b; float yy=dot(q,ax); q+=ax*yy*${(1 / PF - 1).toFixed(4)}; float d=length(q); float shd=mix(1.,smoothstep(${(BR * 0.992).toFixed(5)},${(BR * 1.006).toFixed(5)},d),step(b,0.)); // the globe's shadow
      float same=step(0.,dot(uKeyDir,ax)*dot(v,ax)),ph=.5+.5*dot(v,uKeyDir); vec3 cl=mix(vec3(dot(k.rgb,vec3(.33)))*vec3(1.,.95,.87),k.rgb,smoothstep(.25,.8,k.a)*.6)*vec3(1.03,.98,.92); glow=cl*uKeyCol*shd*mix(.34*(1.-k.a*.6),.62+.25*ph,same)*alpha; s.alb=vec3(0); s.f0=0.;` }));
  rm.material.vertexShader = rm.material.vertexShader.replace('varying vec3 vAx;', 'varying vec3 vAx,vC0;').replace('vAx=mat3(m)*vec3(0,1,0);', 'vAx=mat3(m)*vec3(0,1,0); vC0=modelMatrix[3].xyz;'); rm.material.fragmentShader = rm.material.fragmentShader.replace('varying vec3 vAx;', 'varying vec3 vAx,vC0;');
  rm.material.blending = THREE.CustomBlending; rm.material.blendSrc = THREE.OneFactor; rm.material.blendDst = THREE.OneMinusSrcAlphaFactor; rm.userData.noShadow = true; rm.renderOrder = 3; sat.add(rm);
  world.add('saturnrings', aim(sat, 'saturnrings', 40, 19, -17), { min: 0.0012, max: 40, radius: 0.55 });

  // ---- stars: colour from temperature; convection, limb darkening and corona from each star's own physics
  const star = (id, { T: temp, dT = 0.06, limb, gain, k, warp = 0.4, disp = 0, dk = 1, fine = 0.35, seed = 0, spots = '', soft = 0, cells = false, hue = 1, spin = 0.004, pow = 1.6, tip = 0 }) => {
    const c = blackbody(temp), hot = blackbody(temp * (1 + dT)), cool = blackbody(temp * (1 - dT * 1.6)), r4 = t => t ** 4, S = seed.toFixed(3);
    const D = disp ? `float bl(vec3 q){ return (tnl(q*${(dk * 0.32).toFixed(3)}+${S}+vec3(0,uTime*.0011,0),2.5).r-.5)*1.7+(tnl(q*${(dk * 0.8).toFixed(3)}+${S}+.4+vec3(uTime*.0016,0,0),2.5).b-.5)*.5; }` : '';
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.5, disp ? pick(256, 128) : pick(160, 96), disp ? pick(160, 80) : pick(100, 64)), surface({ cast: false, vertHead: D, vertBody: disp ? `pos=position*(1.+${disp.toFixed(3)}*bl(normalize(position)));` : '', head: D + NB, transparent: soft > 0, depthWrite: true,
      body: /* glsl */`vec3 q=normalize(l); ${disp ? `{ vec3 g=vec3(bl(q+vec3(.03,0,0)),bl(q+vec3(0,.03,0)),bl(q+vec3(0,0,.03)))-bl(q); g=mat3(modelMatrixR)*(g/.03); n=normalize(n-${(disp * 0.8).toFixed(3)}*(g-dot(g,n)*n)); }` : ''} float mu=sat(dot(n,v)); vec3 w=q*${k.toFixed(3)}+${S}; w+=(vec3(tn(w*.37+uTime*.0009).r,tn(w*.37+.31-uTime*.0008).b,tn(w*.37+.67).r)-.5)*${warp.toFixed(3)};
      float c1=1.-smoothstep(.10,.62,tn(w+uTime*.0006).g),c2=1.-smoothstep(.08,.60,tn(w*3.7+.3-uTime*.0012).g),c3=1.-smoothstep(.1,.6,tn(w*13.+uTime*.002).a),lf=tn(w*.33+.5).r; float x=sat(c1*.52+c2*${fine.toFixed(2)}+c3*${(fine * 0.55).toFixed(2)}+(lf-.5)*.9-.05); ${cells ? 'x=sat((1.-tnl(w,1.).g)*1.55-.62+(tn(w*2.1+.2).r-.5)*.85+(tn(w*5.3+uTime*.0011).b-.5)*.45+(c2-.5)*.10);' : ''} float dark=0.,fac=0.; ${spots}
      vec3 cc=mix(${f3(cool)}*${r4(1 - dT * 1.6).toFixed(4)},${f3(hot)}*${r4(1 + dT).toFixed(4)},pow(x,${pow.toFixed(2)}))*(1.-dark)+fac*${f3(hot)}*pow(1.-mu,1.5); vec3 ld=1.-${f3(limb)}*(1.-mu)-${f3(limb.map(u => (1 - u) * 0.45))}*pow(1.-mu,2.); ${hue !== 1 ? `cc*=pow(max(cc,1e-4)/max(cc.r,max(cc.g,cc.b)),vec3(${(hue - 1).toFixed(2)}));` : ''} glow=cc*max(ld,0.)*${gain.toFixed(2)}; s.alb=vec3(0); s.ao=0.; s.f0=0.; ${soft ? `alpha=smoothstep(0.,${soft.toFixed(2)},mu);` : ''}`.replace('modelMatrixR', 'vR') }));
    if (disp) { m.material.vertexShader = m.material.vertexShader.replace('varying vec3 vP', 'varying mat3 vR; varying vec3 vP').replace('vL=position;', 'vL=position; vR=mat3(modelMatrix)/length(modelMatrix[0].xyz);'); m.material.fragmentShader = m.material.fragmentShader.replace('varying vec3 vP', 'varying mat3 vR; varying vec3 vP'); }
    const g = new THREE.Group(); g.add(m); m.userData.noShadow = true; world.add(id, g, { min: 0.0009, max: 30, radius: 0.62, update: s => { m.rotation.y = s.time * spin; } }); g.rotation.z = tip; return c;
  };
  /** Light around a star. r = 1 at its edge; frag sets vec3 c. Fades as the star shrinks to a point. */
  const halo = (id, R, frag, { min = 0.004 } = {}) => { const u = { uF: { value: 0 }, uDim: { value: 1 } }; const b = billboard(`varying vec2 vQ; uniform float uF,uDim; void main(){ vec2 q=vQ*${R.toFixed(2)}; float r=length(q),px=uPx/(uF*.5); vec2 d=q/max(r,1e-4); float out_=smoothstep(1.-px*2.,1.+px*2.,r),end=smoothstep(${R.toFixed(2)},${(R * 0.55).toFixed(2)},r); vec3 c=vec3(0); r=max(r,.95); ${frag} vec2 hu=(gl_FragCoord.xy/uRes-uHole.xy)*vec2(1.,1./uAspect); c*=mix(1.,smoothstep(.96,1.02,length(hu)/max(uHole.z,1e-6)),uHole.w)*uDim; gl_FragColor=vec4(max(c,0.)*end,1.); }`, u, undefined, R / 2);
    world.add(id, b, { scene: 'glow', min, max: 30, radius: R / 2, update: s => { u.uF.value = s.frac; u.uDim.value = 1 - 0.8 * smooth(0.55, 1.3, s.frac); } }); };

  star('siriusb', { T: 25369, dT: 0.02, limb: [0.62, 0.46, 0.26], hue: 1.7, gain: 7.5, k: 0.9, seed: 3.1, fine: 0.15 });
  halo('siriusb', 5, 'float g=exp(-(r-1.)*2.4)*.55+.22/(1.+pow((r-.8)*1.9,2.4)); c=vec3(.42,.60,1.)*g*out_*.75;');
  // Proxima: small, cool and violent
  const SPOT = (n, seed, size, band) => { const R = rng(seed), a = []; for (let i = 0; i < n; i++) { const la = (R() < 0.5 ? -1 : 1) * (band[0] + (band[1] - band[0]) * R()), lo = R() * 6.283, r = size * (0.5 + R()); for (const k of [0, 1]) a.push([Math.cos(la) * Math.cos(lo + k * r * 2.6), Math.sin(la + k * 0.03), Math.cos(la) * Math.sin(lo + k * r * 2.6), r * (k ? 0.6 : 1)]); } return a.map(s => `{ vec3 e=q-vec3(${s.slice(0, 3).map(v => v.toFixed(4)).join(',')}); float d=length(e)/${s[3].toFixed(4)}; if(d<4.){ d+=(tn(q*9.+e*30.).r-.5)*.5+(tn(q*31.).r-.5)*.25; dark=max(dark,smoothstep(1.15,.92,d)*.42+smoothstep(.62,.48,d)*.45); fac+=smoothstep(3.6,1.1,d)*smoothstep(.45,.75,c2*.6+c3*.5)*.8; } }`).join('\n'); };
  star('proximacentauri', { T: 2900, dT: 0.075, limb: [0.42, 0.62, 0.8], gain: 2.5, hue: 1.35, k: 1.5, seed: 1.7, fine: 0.4, warp: 0.6, spots: SPOT(7, 5, 0.12, [0.15, 1.1]), spin: 0.01 });
  const LOOPS = (n, seed, h, lo) => { const R = rng(seed), a = []; for (let i = 0; i < n; i++) { const t = lo ? lo[i] : R() * 6.283, s = h * (0.55 + 0.9 * R()); a.push(`{ vec2 e=vec2(${Math.cos(t).toFixed(4)},${Math.sin(t).toFixed(4)}); vec2 k=vec2(dot(q,vec2(-e.y,e.x)),dot(q,e)-.995)/${s.toFixed(4)}; if(abs(k.x)<2.2&&k.y<2.4&&k.y>-.3&&dot(q,e)>0.){ float n1=tn(vec3(k*.35+${(i * 0.31).toFixed(2)},uTime*.006)).r; k+=(vec2(n1,tn(vec3(k*.6,.4+uTime*.005)).b)-.5)*.7; float a=length(k*vec2(1.,.82)); float arc=exp(-pow((a-.92)/.15,2.))+.6*exp(-pow((a-.62)/.09,2.))+.35*exp(-pow((a-1.2)/.07,2.)); pr+=arc*(.35+.9*n1)*smoothstep(-.1,.25,k.y+.15); } }`); } return a.join('\n'); };
  halo('proximacentauri', 3.4, `float n=tn(vec3(d*.9,.2+uTime*.002)).r; float pr=0.; ${LOOPS(3, 8, 0.15, [0.75, 2.5, 4.4])} c=vec3(1.,.26,.07)*(exp(-(r-1.)*5.)*.5+.05/(r*r))*(.5+n)*out_+vec3(1.,.42,.22)*pr*1.5*out_+vec3(1.,.3,.12)*exp(-abs(r-1.)*60.)*.8;`);
  // The Sun
  star('sun', { T: 5772, dT: 0.075, limb: [0.55, 0.80, 0.97], hue: 1.75, gain: 9.5, k: 4.6, seed: 0.3, fine: 0.42, warp: 0.25, spots: SPOT(6, 21, 0.032, [0.12, 0.5]), spin: 0.003, tip: 0.12, pow: 1.3 });
  halo('sun', 7, `float an=atan(d.y,d.x); float n1=tn(vec3(d*.55,.12+uTime*.0006)).r,n2=tn(vec3(d*1.7,.5+r*.02)).b,n3=tn(vec3(d*5.3,.8+r*.015)).r; float st=smoothstep(.36,.72,n1)*1.5+.18; float fil=.80+.30*smoothstep(.35,.75,n2*.65+n3*.35); float x=r-1.; float cor=(.80*exp(-x*8.)+.26*exp(-x*2.6)*st+.050*exp(-x*.85)*st*st)*fil; float pr=0.; ${LOOPS(5, 12, 0.055, [0.35, 1.15, 2.75, 3.7, 5.35])}
    c=vec3(1.,.90,.78)*cor*out_+vec3(1.,.20,.12)*(pr*1.7+exp(-abs(x-.004)*260.)*1.6)*out_;`, { min: 0.01 });
  { const u = { uK: { value: 0 } }, g = billboard('varying vec2 vQ; uniform float uK; void main(){ float r=length(vQ); gl_FragColor=vec4(vec3(1.,.93,.82)*(exp(-r*r*900.)*9.+exp(-r*17.)*.42+.012/(r*r*30.+.05)*smoothstep(1.,.3,r))*uK,1.); }', u, undefined, 1); // from afar the Sun is only a point, but a fierce one
    world.add('sun', g, { scene: 'glow', min: 0, max: 0.06, unit: 1, radius: 1e9, update: s => { u.uK.value = (1 - smooth(0.012, 0.05, s.frac)) * (1 - 0.86 * smooth(13.6, 16.4, s.L)); g.visible = s.L < 17.2 && s.L > 10.5; g.scale.setScalar(0.085 - 0.05 * smooth(12, 16, s.L)); } }); }
  star('siriusa', { T: 9845, dT: 0.055, limb: [0.78, 0.62, 0.36], hue: 1.75, gain: 6.2, k: 2.2, seed: 2.2, fine: 0.2, spin: 0.02 });
  halo('siriusa', 4.5, 'float n=tn(vec3(d*.8,.3+uTime*.001)).r; c=vec3(.40,.60,1.)*(exp(-(r-1.)*3.6)*.8+exp(-(r-1.)*1.3)*.12)*(.8+.4*n)*out_;');
  star('arcturus', { T: 4286, dT: 0.10, limb: [0.48, 0.70, 0.88], gain: 3.3, hue: 1.6, k: 1.15, seed: 4.4, fine: 0.42, warp: 0.55, disp: 0.006 });
  halo('arcturus', 3.2, 'float n=tn(vec3(d*.8,.6+uTime*.0012)).r,n2=tn(vec3(q*.55,.2+uTime*.001)).b; c=vec3(1.,.46,.17)*(exp(-(r-1.)*5.)*.55+exp(-(r-1.)*1.5)*.12*(.4+1.3*n))*(.72+.56*n2)*out_;');
  star('rigel', { T: 12100, dT: 0.085, limb: [0.80, 0.64, 0.38], hue: 1.8, gain: 5.6, k: 0.75, seed: 5.2, fine: 0.28, warp: 0.7, disp: 0.014, dk: 1.3 });
  halo('rigel', 3.6, 'float n=tn(vec3(d*.9,.1+uTime*.001)).r,n2=tn(vec3(d*2.6,.5-r*.05+uTime*.004)).b; c=vec3(.30,.50,1.)*(exp(-(r-1.)*3.4)*.8+exp(-(r-1.)*1.5)*.13*(.6+.8*n))*(.88+.22*smoothstep(.3,.75,n2))*out_;');
  // Red supergiants: a handful of cells wide as a solar system, no sharp edge, and a skirt of dust
  star('betelgeuse', { T: 3600, dT: 0.17, limb: [0.45, 0.66, 0.88], gain: 3.4, hue: 1.45, cells: true, k: 0.42, seed: 6.35, fine: 0.30, warp: 0.35, disp: 0.085, dk: 0.62, soft: 0.45, spin: 0.0025, pow: 1.9 });
  const DUST = (col, a, b, amp) => `float n=tn(vec3(q*.17,.3+uTime*.0007)).r,n2=tn(vec3(q*.42,.7-uTime*.001)).b,n3=tn(vec3(q*1.1,.1)).r; float cl=smoothstep(.34,.74,n*.55+n2*.32+n3*.18),x=max(r-.93,0.); float ok=smoothstep(.86,1.06,r); c=${col}*(exp(-x*${a})*.62+exp(-x*${b})*${amp}*cl*cl)*ok*(.65+.7*n3);`;
  halo('betelgeuse', 4.6, DUST('vec3(1.,.30,.095)', '5.2', '1.5', '.10'));
  star('vycma', { T: 3490, dT: 0.20, limb: [0.45, 0.68, 0.9], gain: 3.4, hue: 1.6, cells: true, k: 0.36, seed: 7.15, fine: 0.32, warp: 0.4, disp: 0.15, dk: 0.60, soft: 0.55, spin: 0.002, pow: 2.0 });
  halo('vycma', 6.5, DUST('vec3(1.,.27,.075)', '4.2', '.95', '.13') + ` float arc=exp(-pow((length(q-vec2(.9,.5))-2.6-.5*(n-.5))/.24,2.))*smoothstep(.2,.9,dot(d,normalize(vec2(-.8,-.6))))+exp(-pow((length(q-vec2(-.5,.2))-2.2-.7*(n-.5))/.20,2.))*smoothstep(.3,.95,dot(d,normalize(vec2(.55,.83)))); c+=vec3(1.,.38,.15)*arc*.10*(.4+1.2*n3)*ok;`);

  // ---- orbits: JPL elements, brightest just behind each planet
  const NAMES = { mercury: ['Mercury', [0.75, 0.68, 0.62]], venus: ['Venus', [0.95, 0.83, 0.6]], earth: ['Earth', [0.45, 0.68, 1]], mars: ['Mars', [1, 0.5, 0.32]], jupiter: ['Jupiter', [0.95, 0.74, 0.54]], saturn: ['Saturn', [0.95, 0.86, 0.62]], uranus: ['Uranus', [0.6, 0.92, 0.95]], neptune: ['Neptune', [0.42, 0.6, 1]] };
  const loop = (name, n = 1500) => A.orbit(name, n).slice(0, n).map(p => A.mul(p, 1 / A.AU));
  for (const [name, [label, col]] of Object.entries(NAMES)) {
    const here = A.planet(name), h = A.mul(here, 1 / A.AU), P = loop(name); let k = 0, best = 9e9; P.forEach((p, i) => { const d = A.len(A.sub(p, h)); if (d < best) best = d, k = i; });
    const tail = [h, ...Array.from({ length: P.length }, (_, i) => P[(k - i - 1 + 2 * P.length) % P.length])]; const r = ribbon(tail, { col: col.map(v => v * (name === 'earth' || name === 'neptune' ? 1.5 : 0.8)), px: name === 'earth' || name === 'neptune' ? 1.7 : 1.1, weight: u => 0.20 + 0.80 * Math.max(0, 1 - u * 1.25) ** 1.6 }), size = 2 * A.PLANETS[name][0] * A.AU, at = A.add(A.SUN_POS, here);
    world.add('neptuneorbit', r, { unit: A.AU, size, pos: () => A.SUN_POS, min: 0.012, max: 90, radius: 0.6, update: s => { const a = smooth(0.014, 0.05, s.frac) * (1 - smooth(2.6, 14, s.frac)), g = ctx.giant ?? 0; r.userData.u.uA.value = a * (1 - 0.55 * g); const la = smooth(0.1, 0.2, s.frac) * (1 - smooth(1.5, 2.6, s.frac)) * (1 - g); if (la > 0.02) ui.labels.push({ pos: at, dot: 3, text: label, a: la * 0.85, size: 0.95, dx: 10, dy: 0 }); } });
  }
  { // the Moon's own orbit, sampled from the same ephemeris as its position
    const m = A.sub(A.MOON_POS, A.EARTH_CENTRE), n = A.norm(A.cross(m, A.cross(A.ecliptic([Math.cos(2.1) * 0.0896, Math.sin(2.1) * 0.0896, 0.996]), m))), e1 = A.norm(m), e2 = A.norm(A.cross(n, e1)), P = Array.from({ length: 721 }, (_, i) => { const a = -i / 720 * 2 * Math.PI; return A.add(A.mul(e1, 0.5 * Math.cos(a)), A.mul(e2, 0.5 * Math.sin(a))); });
    const r = ribbon(P, { col: [0.85, 0.85, 0.92], px: 1.3, weight: u => 0.22 + 0.78 * Math.max(0, 1 - u * 1.2) ** 1.5 }); world.add('moonorbit', r, { pos: () => A.EARTH_CENTRE, min: 0.01, max: 40, radius: 0.6, update: s => { r.userData.u.uA.value = smooth(0.02, 0.1, s.frac) * (1 - smooth(1.2, 2.1, s.frac)); const la = smooth(0.12, 0.3, s.frac) * (1 - smooth(1.2, 2.2, s.frac)); if (la > 0.02 && s.L > 8.95) ui.labels.push({ pos: A.MOON_POS, dot: 6, text: 'The Moon', a: la * 0.8, size: 0.95, dx: 12 }, { pos: A.EARTH_CENTRE, dot: 0, text: 'Earth', a: la * 0.8, size: 0.95, dx: 16 }); } });
  }
  // which orbits each giant would swallow: the same orbits, centred on the star
  ctx.giant = 0; const giants = {}; 
  for (const [id, list] of Object.entries({ arcturus: ['mercury'], rigel: ['mercury', 'venus'], betelgeuse: ['mercury', 'venus', 'earth', 'mars', 'jupiter'], vycma: ['earth', 'mars', 'jupiter', 'saturn'] })) {
    const S = J.byId[id], stopB = J.pose(S.t).B, eaten = list.filter(n => A.PLANETS[n][0] * 2 * A.AU < S.size), said = eaten.map(n => NAMES[n][0]); list.forEach((name, i) => {
      const [label, col] = NAMES[name], P = loop(name, 900), inside = A.PLANETS[name][0] * 2 * A.AU < S.size, back = ribbon([...P, P[0]], { col: col.map(v => 0.35 + 0.65 * v), px: 1.5, depthTest: false }), size = 2 * A.PLANETS[name][0] * A.AU;
      const want = inside ? 0 : 0.30; let at = P[0], best = -9; for (const p of P) { const x = A.dot(p, stopB[0]), z = A.dot(p, stopB[2]), c = Math.cos(Math.atan2(x, z) - want); if (c > best) best = c, at = p; }
      world.add(id, back, { unit: A.AU, size, min: 0.004, max: 6, radius: 0.6, scene: 'main', update: s => { const f = S.size / s.W, a = smooth(0.16, 0.34, f) * (1 - smooth(1.1, 2.0, f)); giants[id] = a; back.userData.u.uA.value = a * (inside ? 0.62 : 0.85); back.renderOrder = 8; if (a > 0.02 && (!inside || name === eaten.at(-1))) ui.labels.push({ pos: A.add(J.place(id, s.L), A.mul(at, A.AU)), text: inside ? `swallowed: the orbit${said.length > 1 ? 's' : ''} of ${said.length > 1 ? said.slice(0, -1).join(', ') + ' and ' : ''}${said.at(-1)}` : `${label}’s orbit`, a: a, size: 0.98, dx: 0, dy: 15, align: 'center' }); } });
    });
  }
  ctx.onFrame.push(() => { ctx.giant = Math.max(0, ...Object.values(giants)); for (const k in giants) giants[k] = 0; });

  // ---- 33,000 catalogued small bodies
  { const raw = new Float32Array(await world.bin('data/smallbodies.bin.gz')), n = raw.length / 4, D = new Float32Array(n * 4), C = new Float32Array(n * 3), R = rng(9), K = [[1, 0.80, 0.58], [0.72, 0.95, 0.72], [0.56, 0.72, 1]];
    for (let i = 0; i < n; i++) { const w = A.ecliptic([raw[i * 4], raw[i * 4 + 1], raw[i * 4 + 2]]), k = raw[i * 4 + 3]; D.set([...w, (k === 2 ? 0.40 : k === 1 ? 0.07 : 0.17) * (0.4 + 1.2 * R())], i * 4); C.set(K[k], i * 3); }
    const p = points(D, { colour: C, size: 0.95, max: 1 }); world.add('neptuneorbit', p, { unit: A.AU, size: 8 * A.AU, pos: () => A.SUN_POS, min: 0.0012, max: 40, radius: 12, update: s => { p.userData.u.uGain.value = smooth(11.35, 12.1, s.L) * (1 - smooth(14.1, 14.9, s.L)) * (1 - 0.6 * ctx.giant); const la = smooth(0.12, 0.3, s.frac) * (1 - smooth(1.4, 2.2, s.frac)) * (1 - ctx.giant), lb = smooth(12.7, 13, s.L) * (1 - smooth(13.35, 13.6, s.L)) * (1 - ctx.giant); const lab = (l, r, t, a) => ui.labels.push({ pos: A.add(A.SUN_POS, A.mul(A.ecliptic([Math.cos(l) * r, Math.sin(l) * r, 0]), A.AU)), text: t, a: a * 0.6, align: 'center', dx: 0, size: 0.9, col: '222,206,178' }); if (la > 0.02) lab(4.1, 2.8, 'asteroid belt', la); if (lb > 0.02) lab(3.6, 45, 'Kuiper belt', lb); } }); }

  // ---- heliosphere: where the Sun's wind gives way to the wind between the stars
  { const nose = V(...A.ecliptic([Math.cos(255.4 * Math.PI / 180) * 0.996, Math.sin(255.4 * Math.PI / 180) * 0.996, 0.089])), h = volume([330, 330, 330], /* glsl */`
      const float N=${pick(56, 20)}.; float dt=(t1-t0)/N; for(float i=0.;i<N;i++){ vec3 p=o+d*(t0+(i+j)*dt); float r=length(p); vec3 e=p/max(r,1e-3); float c=dot(e,uNose); float R=113.*pow(2./(1.35+c),.38); vec3 q=p*.0042; float n1=tn(q*.8-uNose*uTime*.002).r,n2=tn(q*2.3+.3-uNose*uTime*.004).b; R*=1.+.10*(n1-.5)*(1.4-c);
        float hp=exp(-pow((r-R)/(5.+3.*n2),2.)),wall=exp(-pow((r-R*(1.10+.06*n1))/11.,2.))*pow(sat(c*.5+.55),3.),ts=exp(-pow((r-R*.72)/3.5,2.)); float sheath=smoothstep(R*.72,R*.76,r)*smoothstep(R,R*.95,r),in_=smoothstep(R*.72,R*.55,r)*exp(-r/46.); float str=.35+1.3*smoothstep(.35,.7,n2);
        float bow=exp(-pow((r-R*1.42)/16.,2.))*pow(sat(c),2.)*.35; float fade=smoothstep(330.,215.,r);
        vec3 e1=vec3(.16,.34,1.)*hp*.85*str+vec3(.62,.24,.95)*wall*.55*str+vec3(1.,.52,.26)*ts*.20+vec3(.10,.22,.62)*sheath*.17*str+vec3(1.,.62,.34)*in_*.12+vec3(.3,.25,.8)*bow*.25; acc.rgb+=e1*fade*dt*.0105; }  acc*=uA; acc.a=0.;`, { head: 'uniform vec3 uNose; uniform float uA;', uniforms: { uNose: { value: nose }, uA: { value: 1 } } });
    world.add('heliosphere', h, { scene: 'vol', unit: A.AU, pos: () => A.SUN_POS, min: 0.006, max: 7, radius: 1.5, update: s => { h.material.uniforms.uA.value = smooth(0.008, 0.05, s.frac) * (1 - smooth(0.95, 2.4, s.frac)); const a = smooth(0.18, 0.32, s.frac) * (1 - smooth(0.7, 1.1, s.frac)), P = (v, r) => A.add(A.SUN_POS, A.mul([v.x, v.y, v.z], r * A.AU)); if (a > 0.02) { ui.labels.push({ pos: P(nose, 128), text: 'heliopause', a: a * 0.75, size: 0.9, align: 'center', dx: 0, dy: -16 }, { pos: P(nose, 170), text: 'we are flying this way', a: a * 0.6, size: 0.85, align: 'center', dx: 0, dy: 10 }); } } }); }

  // ---- Oort cloud: a flattened heart inside a round, thin shell of comets
  { const R = rng(17), n = pick(90000, 40000), D = new Float32Array(n * 4), gs = () => { let u; do u = R(); while (!u); return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.2832 * R()); };
    for (let i = 0; i < n; i++) { const inner = R() < 0.36, r = inner ? 2 * (20 / 2) ** (R() ** 0.8) : 20 * (1 - R() * (1 - (100 / 20) ** -0.55)) ** (-1 / 0.55); let v = A.norm([gs(), gs(), gs()]); if (inner) { v = A.norm([v[0], v[1], v[2] * (0.12 + 0.5 * (r / 20) ** 1.5)]); v = A.ecliptic(v); } D.set([...A.mul(v, r), (0.10 + 0.5 * R() ** 5) * (inner ? 0.30 : 1)], i * 4); }
    const p = points(D, { col: [0.62, 0.78, 1], size: 0.95, max: 1.6, grow: 0.5 }); world.add('oort', p, { unit: 1000 * A.AU, pos: () => A.SUN_POS, min: 0.004, max: 40, radius: 0.55, update: s => { p.userData.u.uGain.value = 1.15 * smooth(0.006, 0.05, s.frac) * (0.45 + 0.55 * smooth(0.05, 0.4, s.frac)) * (1 - smooth(5, 34, s.frac)); } });
    const g = volume([100, 100, 100], `const float N=${pick(30, 14)}.; float dt=(t1-t0)/N; for(float i=0.;i<N;i++){ vec3 p=o+d*(t0+(i+j)*dt); float r=length(p); float n=tn(p*.007).r; acc.rgb+=vec3(.20,.34,.80)*(exp(-r/7.)*.9+.055*smoothstep(100.,55.,r)*smoothstep(8.,40.,r)*(.4+1.2*n))*dt*.017; } acc*=uA; acc.a=0.;`, { head: 'uniform float uA;', uniforms: { uA: { value: 1 } } });
    world.add('oort', g, { scene: 'vol', unit: 1000 * A.AU, pos: () => A.SUN_POS, min: 0.006, max: 12, radius: 0.9, update: s => { g.material.uniforms.uA.value = smooth(0.01, 0.08, s.frac) * (1 - smooth(3, 11, s.frac)); } }); }
}
