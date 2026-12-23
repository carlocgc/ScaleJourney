// Visitors from a bacterium to a golf ball, standing on the same patch of skin.
import * as THREE from '../../vendor/three.module.js';
import { material } from '../render/pipeline.js';
import { LIGHT } from '../render/glsl.js';
import { loadMesh, surface, dress, instanced } from '../render/mesh.js';
import { rng } from './quantum.js';
import { stage } from '../shots.js';
import { smooth } from '../engine.js';
import { pick } from '../quality.js';

const V = (...a) => new THREE.Vector3(...a);
const tube = (pts, r, n = 120, seg = 8) => dress(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, r, seg));
/** Bump from tiling noise, in local units. */
const NB = /* glsl */`vec3 nb(vec3 n,vec3 q,float k,float e){ vec3 g=vec3(tn(q+vec3(e,0,0)).r,tn(q+vec3(0,e,0)).r,tn(q+vec3(0,0,e)).r)-tn(q).r; g/=e; return normalize(n-k*(g-dot(g,n)*n)); }`;
/** Turn a model to face right/up/back axes given in stage coordinates. */
const face = (fwd, up = [0, 1, 0]) => { const z = V(...stage(...fwd)).normalize(), y = V(...up), x = y.clone().cross(z).normalize(); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z)); };

export async function build(ctx) {
  const { world } = ctx, R = rng(21);
  const [gT, gA, gB] = await Promise.all(['tardigrade', 'ant', 'bee'].map(n => loadMesh(world, `models/${n}.mesh.gz`)));

  // ---- E. coli: 2 um long, 0.8 um wide; flagella 20 nm, fimbriae 7 nm
  const eco = new THREE.Group(), cap = new THREE.SphereGeometry(0.2, pick(128, 64), pick(96, 48)); { const p = cap.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setY(i, y + Math.sign(y) * 0.3 * Math.min(1, Math.abs(y) / 0.012)); } }
  eco.add(new THREE.Mesh(dress(cap), surface({ head: NB, vertBody: 'float q=tn(pos*1.3+.2).r-.5; pos+=nor*q*.030;', transparent: false,
    body: `n=nb(n,l*2.1,.012,.012); n=nb(n,l*7.+.3,.0035,.006); n=nb(n,l*23.+.7,.0011,.004); s.n=n; float m=tn(l*2.6).r,k=tn(l*11.).r; s.alb=mix(vec3(.20,.42,.33),vec3(.50,.66,.42),smoothstep(.3,.7,m))*(.7+.6*k); s.rough=.38; s.wrap=.4; float rim=pow(1.-sat(dot(n,v)),2.2); s.sss=vec3(.55,.9,.6)*.55; glow=vec3(.50,.85,.62)*rim*.16; s.ao=.75+.5*(k-.5);` })));
  const fl = surface({ body: 's.alb=vec3(.62,.70,.50); s.rough=.4; s.wrap=.5; s.sss=vec3(.4,.5,.3);' });
  for (let i = 0; i < 6; i++) { const a = i * 1.05 + 0.3, root = V(Math.cos(a) * 0.19, -0.10 - 0.075 * i, Math.sin(a) * 0.19), pts = [], ph = i * 0.42; for (let k = 0; k <= 90; k++) { const u = k / 90, s = Math.min(1, u * 5), y = -0.35 - 2.9 * u, hx = 0.10 + 0.02 * i / 6, t = u * 18 + ph; const q = V(Math.cos(t) * hx, y, Math.sin(t) * hx); q.x += 0.35 * u * u; pts.push(root.clone().multiplyScalar(1.02).lerp(q, s * s * (3 - 2 * s))); } eco.add(new THREE.Mesh(tube(pts, 0.005, 420, 7), fl)); }
  const pil = [], cy = new THREE.CylinderGeometry(1, 1, 1, 5, 6, true).translate(0, 0.5, 0); for (let i = 0; i < 420; i++) { const y = (R() - 0.5) * 0.98, a = R() * 6.283, cylr = Math.abs(y) > 0.3 ? Math.sqrt(Math.max(0, 0.04 - (Math.abs(y) - 0.3) ** 2)) : 0.2, p = V(Math.cos(a) * cylr, y, Math.sin(a) * cylr), n = V(p.x, Math.abs(y) > 0.3 ? y - Math.sign(y) * 0.3 : 0, p.z).normalize(), d = n.clone().add(V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.9)).normalize(); pil.push(new THREE.Matrix4().compose(p.multiplyScalar(0.985), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d), V(0.0018, 0.10 + 0.22 * R(), 0.0018))); }
  eco.add(new THREE.Mesh(instanced(dress(cy), pil), surface({ instanced: true, vertBody: 'pos.x+=sin(pos.y*2.4+inst[3].x*30.)*pos.y*26.; pos.z+=sin(pos.y*3.1+inst[3].y*40.)*pos.y*18.;', body: 's.alb=vec3(.55,.66,.5); s.rough=.5; s.wrap=.6; s.sss=vec3(.3,.4,.3);' })));
  world.add('ecoli', eco, { min: 0.0015, max: 5, radius: 2.6, update: s => { eco.quaternion.copy(face([0.25, 0.1, 1])).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, s.time * 0.12, 1.12))); } });

  // ---- red blood cell: the Evans-Fung measured profile
  const prof = []; const T = q => 0.5 * Math.sqrt(Math.max(0, 1 - q * q)) * (0.81 + 7.83 * q * q - 4.39 * q ** 4) / 7.82; for (let i = 0; i <= 60; i++) { const q = Math.sin(i / 60 * Math.PI / 2); prof.push(new THREE.Vector2(q * 0.5, -T(q))); } for (let i = 59; i >= 0; i--) { const q = Math.sin(i / 60 * Math.PI / 2); prof.push(new THREE.Vector2(q * 0.5, T(q))); }
  const rg = dress(new THREE.LatheGeometry(prof, 128)), rm = surface({ head: NB, vertBody: 'pos+=nor*(tn(pos*.55+.3).r-.5)*.035;', body: `n=nb(n,l*1.6,.012,.02); n=nb(n,l*9.,.0016,.006); s.n=n; float q=length(l.xz)*2.; s.alb=mix(vec3(.26,.012,.012),vec3(.42,.050,.035),smoothstep(.75,.2,q)); s.rough=.32; s.wrap=.35; s.sss=vec3(.62,.035,.022)*(.5+.5*smoothstep(.6,.1,q)); float rim=pow(1.-sat(dot(n,v)),3.); glow=vec3(.9,.12,.07)*rim*.22;` });
  const rbc = new THREE.Group(), cells = [[0, 0, 0, -0.42, 0.40], [0.42, 0.78, -0.55, 0.9, 0.3], [1.02, -0.50, -0.30, -0.9, -0.2]].map(([x, y, z, a, b]) => { const m = new THREE.Mesh(rg, rm); m.position.set(...stage(x, y, z)); m.userData.e = [a, b]; rbc.add(m); return m; });
  world.add('rbc', rbc, { min: 0.0015, max: 5, radius: 1.4, update: s => cells.forEach((m, i) => { const w = s.time * (0.10 + 0.03 * i) + i * 2; m.quaternion.setFromUnitVectors(V(0, 1, 0), V(...stage(m.userData.e[0] + 0.12 * Math.cos(w), m.userData.e[1] + 0.12 * Math.sin(w), 0.75)).normalize()); }) });

  // ---- one human hair, lying across the skin
  const HL = 60, hg = new THREE.CylinderGeometry(0.5, 0.5, HL, pick(96, 40), pick(900, 300), true), hair = new THREE.Mesh(dress(hg), surface({
    head: NB + `vec3 cut(vec3 l){ float a=atan(l.z,l.x); float y=l.y*13.+tn(vec3(cos(a)*.16,l.y*.09,sin(a)*.16)).r*5.+tn(vec3(cos(a)*.5,l.y*.4,sin(a)*.5)+.4).b*2.2; float i=floor(y),f=fract(y); return vec3(f,hash11(i),i); }`,
    vertBody: 'float y=pos.y; pos.xz+=vec2(sin(y*.11)*.9+sin(y*.05+1.)*1.4-.77*1.4,sin(y*.09+2.)*.0)*(1.-exp(-y*y*.02)); float yy=pos.y*13.+tn(vec3(position.x*.32,position.y*.09,position.z*.32)).r*5.; pos.xz+=normalize(position.xz)*(fract(yy)*.010);',
    body: `vec3 k=cut(l); float e=.004; vec3 ax=vec3(0,1,0); float up=smoothstep(.90,1.,k.x)+smoothstep(.12,0.,k.x)*.6; n=normalize(n+ax*(.10-1.3*smoothstep(.90,1.,k.x))); n=nb(n,l*vec3(1.,.12,1.)*2.7,.012,.01); n=nb(n,l*6.,.0035,.008); s.n=n; float m=tn(l*vec3(.4,.05,.4)).r; s.alb=mix(vec3(.085,.040,.018),vec3(.23,.115,.05),m)*(1.-.45*smoothstep(.12,0.,k.x)); s.rough=.33+.15*k.y; s.f0=.055; s.wrap=.25; s.sss=vec3(.55,.24,.08)*.35; s.ao=1.-.5*smoothstep(.10,0.,k.x);` }));
  world.add('hair', hair, { min: 0.002, max: 6, radius: HL / 2, update: () => { hair.quaternion.setFromUnitVectors(V(0, 1, 0), V(...stage(0.90, 0.03, -0.44)).normalize()); } });

  // ---- egg: 110 um of cytoplasm inside its clear coat (163 um across)
  const egg = new THREE.Mesh(new THREE.SphereGeometry(0.80, 64, 48), material({ lib: LIGHT, transparent: true, depthWrite: true, uniforms: { uInv: { value: new THREE.Matrix4() }, uPV: { value: new THREE.Matrix4() } },
    vert: `varying vec3 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    cast: `varying vec3 vP; void main(){ if(ign(gl_FragCoord.xy)>.72) discard; gl_FragColor=vec4(1); }`,
    frag: /* glsl */`varying vec3 vP; uniform mat4 uInv,uPV; 
    float body(vec3 p){ return length(p)-.5-(tn(p*.45+.3).r-.5)*.022; }
    void main(){ vec3 o=(uInv*vec4(uCam,1.)).xyz,d=normalize((uInv*vec4(vP,1.)).xyz-o),L=normalize(mat3(uInv)*uKeyDir); const float RZ=.741; vec2 z=raySphere(o,d,RZ); if(z.x<0.) discard; vec3 col=vec3(0); float a=0.;
      vec3 pz=o+d*z.x,nz=pz/RZ,v=-d; float fr=pow(1.-sat(dot(nz,v)),3.5); float str=tn(pz*3.1).r*.5+tn(pz*9.+.2).r*.5; vec3 h=normalize(L+v); float sp=pow(sat(dot(nz,h)),260.)*3.+pow(sat(dot(nz,h)),24.)*.05;
      // clear coat: brightest where the ray skims through its thickness
      vec2 zi=raySphere(o,d,.565); float path=(z.y-z.x)-(zi.x>0.?zi.y-zi.x:0.); float gl=1.-exp(-path*1.05*(.75+.5*str)); float lz=.35+.65*sat(dot(nz,L)*.5+.5); vec3 zc=mix(vec3(.62,.50,.44),vec3(.95,.86,.76),lz)*lz; col+=zc*gl*gl*.40*uKeyCol; a+=gl*gl*.42;
      // the egg itself
      vec2 e=raySphere(o,d,.515); if(e.x>0.){ float t=e.x; for(int i=0;i<12;i++){ float s=body(o+d*t); if(s<.0004||t>e.y) break; t+=s*.8; } vec3 p=o+d*t; if(body(p)<.004){ vec3 n=normalize(vec3(body(p+vec3(.01,0,0)),body(p+vec3(0,.01,0)),body(p+vec3(0,0,.01)))-body(p)); float T=1.; vec3 s=vec3(0); float j=ign(gl_FragCoord.xy); for(float i=0.;i<18.;i++){ float q=(i+j)*.016; vec3 x=p+d*q; if(length(x)>.52) break; float g=tn(x*4.7).r,g2=tn(x*11.+.4).a,dn=(.25+2.2*smoothstep(.42,.72,g)+1.7*smoothstep(.45,.2,g2))*8.; float depth=max(.5-length(x),0.),sh=exp(-max(.5-dot(x,L),0.)*2.6)*1.5; vec3 c=mix(vec3(.95,.60,.34),vec3(.46,.19,.12),smoothstep(.35,.70,g))+vec3(.4,.36,.22)*smoothstep(.40,.18,g2); s+=T*(1.-exp(-dn*.016))*c*(sh*1.35+.045)*uKeyCol; T*=exp(-dn*.016); }
          float ndl=dot(n,L); vec3 hh=normalize(L+v); s=s*.62+.30*pow(sat(dot(n,hh)),26.)*uKeyCol*.35; float rim=pow(1.-sat(dot(n,v)),2.6); s+=vec3(.95,.62,.42)*rim*.30*uKeyCol*(.3+.7*sat(ndl+.4)); col=mix(s,col,a*.42); a=1.; } }
      // the first polar body, tucked under the coat
      vec3 pc=normalize(vec3(-.55,.62,.35))*.60; vec2 q=raySphere(o-pc,d,.068); if(q.x>0.&&(e.x<0.||q.x<e.x+.1)){ vec3 p=o-pc+d*q.x,n=p/.068; float k=.25+.75*sat(dot(n,L)*.7+.3); vec3 c=vec3(.95,.66,.48)*k*uKeyCol*(.6+.5*tn(p*9.).r); float w=smoothstep(.0,.35,dot(n,v)); col=mix(col,c*.75,w*.8); a=max(a,w*.85); }
      col+=(sp*uKeyCol+uAmbUp*fr*1.6)*vec3(1.,.97,.92)*.5; a=max(a,fr*.6); vec3 pw=vP; gl_FragColor=vec4(col/max(a,.001),a); }`,
  })); egg.renderOrder = 20; world.add('egg', egg, { min: 0.002, max: 6, radius: 0.85, update: () => { egg.updateMatrixWorld(true); egg.material.uniforms.uInv.value.copy(egg.matrixWorld).invert(); } });

  // follicle cells still clinging to it, about 10 um each
  const cg = dress(new THREE.IcosahedronGeometry(1, pick(8, 4))), cm = []; for (let i = 0; i < 700 && cm.length < 230; i++) { const d = V(R() - 0.5, R() - 0.5, R() - 0.5); if (d.length() > 0.5) continue; d.normalize(); const f = d.dot(V(...stage(-0.25, 0.3, 0.9)).normalize()); if (f > 0.30 + 0.25 * R()) continue; const r = 0.785 + 0.10 * R() * R(), s = 0.038 + 0.016 * R(); cm.push(new THREE.Matrix4().compose(d.multiplyScalar(r), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.clone().normalize()), V(s, s * (0.8 + 0.6 * R()), s * (0.85 + 0.3 * R())))); }
  world.add('egg', new THREE.Mesh(instanced(cg, cm), surface({ instanced: true, head: NB, vertBody: 'pos*=1.+(tn(pos*.28+inst[3].xyz*3.).r-.5)*.75;', body: 'n=nb(n,l*.45,.10,.06); s.n=n; float k=tn(l*.35+.4).r; s.alb=mix(vec3(.78,.42,.30),vec3(.42,.16,.20),smoothstep(.45,.70,k)); s.rough=.42; s.wrap=.45; s.sss=vec3(.95,.52,.34)*.65; float rim=pow(1.-sat(dot(n,v)),2.5); glow=vec3(1.,.66,.46)*rim*.14*uKeyCol;' })), { min: 0.002, max: 6, radius: 0.95 });

  // ---- tardigrade: a scan of a real one, turned back onto its feet
  const tf = V(0.518, 0.83, -0.207), tu = V(-0.778, 0.357, -0.517), TQ = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(tu.clone().cross(tf), tu, tf)).invert();
  const tard = new THREE.Mesh(gT, surface({ head: NB, body: `n=nb(n,l*3.1,.005,.008); n=nb(n,l*11.,.0012,.004); s.n=n; float m=tn(l*1.3).r,k=tn(l*5.).b; s.alb=mix(vec3(.30,.20,.12),vec3(.52,.40,.27),smoothstep(.3,.7,m*.6+k*.4)); s.alb=mix(s.alb,vec3(.34,.20,.16),smoothstep(.48,.72,tn(l*.9+.4).b)*.5); s.rough=.30; s.f0=.05; s.wrap=.5; s.sss=vec3(1.,.60,.34)*(.45+.6*(1.-thick)); s.ao=ao; float rim=pow(1.-sat(dot(n,v)),3.); glow=vec3(1.,.66,.40)*(rim*.16+.10*(1.-thick))*uKeyCol;` }));
  world.add('tardigrade', tard, { unit: 5e-4 / 1.164, min: 0.002, max: 6, radius: 0.8, update: () => { tard.quaternion.copy(face([-1, 0, 0.42])).multiply(TQ); } });

  // ---- ant and honeybee
  const ant = new THREE.Mesh(gA, surface({ head: NB, body: `n=nb(n,l*6.,.0045,.005); n=nb(n,l*vec3(23.,7.,23.),.0014,.003); s.n=n; float m=tn(l*2.).r; s.alb=mix(vec3(.014,.010,.009),vec3(.060,.032,.020),smoothstep(.4,.75,m)); s.alb=mix(s.alb,tint.rgb*tint.rgb*.12,.3); s.rough=.30+.2*tn(l*9.).r; s.f0=.05; s.wrap=.1; s.sss=vec3(.30,.10,.04)*(1.-thick)*.16; s.ao=ao;` }));
  world.add('ant', ant, { min: 0.002, max: 6, radius: 0.8, update: () => { ant.quaternion.copy(face([-0.8, 0.02, 0.45])); } });
  const bee = new THREE.Mesh(gB, surface({ alphaToCoverage: true, side: THREE.DoubleSide, head: NB, body: `float wing=step(tint.a,.6); vec3 k=tint.rgb*tint.rgb; s.alb=k*1.15; n=nb(n,l*9.,.0025,.004); s.n=n; s.rough=.46; s.wrap=.3; s.sss=k*vec3(1.4,.9,.5)*(1.-thick)*.8; s.ao=ao; if(wing>.5){ s.alb=vec3(.30,.24,.16); s.rough=.16; s.f0=.06; s.sss=vec3(.9,.7,.45)*.8; s.wrap=.7; float f=pow(1.-abs(dot(n,v)),2.); alpha=.30+.5*f; glow=(.5+.5*cos(6.28*(dot(n,v)*1.6+l.x*2.+vec3(0,.33,.67))))*.05*uKeyCol; }`,
    cast: `void main(){ if(vTint.a<.6&&ign(gl_FragCoord.xy)>.3) discard; gl_FragColor=vec4(1); }` }));
  world.add('honeybee', bee, { min: 0.002, max: 6, radius: 0.8, update: () => { bee.quaternion.copy(face([-0.72, 0, 0.62])); } });

  // ---- golf ball: 362 dimples in the usual icosahedral pattern, 0.25 mm deep
  const seeds = []; { const g = new THREE.IcosahedronGeometry(1, 5).attributes.position, seen = new Set(); for (let i = 0; i < g.count; i++) { const k = [g.getX(i), g.getY(i), g.getZ(i)].map(x => x.toFixed(3)).join(); if (!seen.has(k)) { seen.add(k); seeds.push(g.getX(i), g.getY(i), g.getZ(i)); } } }
  const bg = new THREE.IcosahedronGeometry(0.5, pick(62, 34)), bp = bg.attributes.position, bn = bg.attributes.normal, ba = new Uint8Array(bp.count * 2), DR = 0.082, DD = 0.0062, rd = [...Array(seeds.length / 3)].map((_, i) => DR * (0.90 + 0.10 * Math.sin(i * 2.4)));
  for (let i = 0; i < bp.count; i++) { const x = bp.getX(i) * 2, y = bp.getY(i) * 2, z = bp.getZ(i) * 2; let b = -1, bi = 0; for (let k = 0; k < seeds.length; k += 3) { const d = x * seeds[k] + y * seeds[k + 1] + z * seeds[k + 2]; if (d > b) { b = d; bi = k; } } const a = Math.acos(Math.min(1, b)), q = a / rd[bi / 3] * 0.98, n = V(x, y, z); let dep = 0; if (q < 1.12) { const s = Math.min(1, q); dep = DD * (1 - s * s); const e = q > 0.86 ? smooth(1.12, 0.86, q) : 1; dep *= e; const slope = 2 * DD * Math.min(q, 1) / (rd[bi / 3] * 0.5) * e, t = V(seeds[bi], seeds[bi + 1], seeds[bi + 2]).addScaledVector(n, -b).normalize(); if (a > 1e-3) n.addScaledVector(t, slope).normalize(); } const r = 0.5 - dep; bp.setXYZ(i, x * r, y * r, z * r); bn.setXYZ(i, n.x, n.y, n.z); ba[i * 2] = 255 * (1 - dep / DD * 0.25); ba[i * 2 + 1] = 200; }
  bg.setAttribute('aux', new THREE.BufferAttribute(ba, 2, true));
  const ball = new THREE.Mesh(bg, surface({ head: NB, body: `n=nb(n,l*5.,.0012,.006); s.n=n; float sc=smoothstep(.70,.80,tn(l*vec3(1.1,6.,1.1)).r)*smoothstep(.5,.7,tn(l*.9).b); s.alb=mix(vec3(.80,.79,.75),vec3(.52,.46,.38),sc*.5+.10*tn(l*.7).r); s.rough=.20+.3*sc; s.f0=.05; s.wrap=.12; s.sss=vec3(.8,.76,.68)*.25; s.ao=ao*mix(.55,1.,smoothstep(-.5,-.1,l.y));` }));
  world.add('golfball', ball, { min: 0.002, max: 8, radius: 0.55 });
}
