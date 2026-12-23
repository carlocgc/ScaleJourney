// The spine from nucleus to hand. Our cell sits 45 um under the back of a hand; a notch cut toward the
// camera shows the tissue it belongs to, and closes again once it is too small to matter.
import * as THREE from '../../vendor/three.module.js';
import { material, bake, U, Pass } from '../render/pipeline.js';
import { LIGHT } from '../render/glsl.js';
import { loadMesh, surface } from '../render/mesh.js';
import { rng } from './quantum.js';
import { stage, DEPTH } from '../shots.js';
import { smooth } from '../engine.js';
import { LITE, pick } from '../quality.js';

const BK = pick(2048, 1024), S1 = pick(3072, 1536), S2 = pick(2048, 1024); // baked maps: skin, near tissue, far tissue

const h = Math.SQRT1_2, V = (...a) => new THREE.Vector3(...a);
export const FACING = new THREE.Matrix4().set(0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1); // the person looks west, at the pyramid

// ---- skin surface: furrows, finer lines, flakes. One 6 mm tile, height in units of 60 um.
const VOROP = /* glsl */`vec3 voroP(vec2 x,vec2 per,float sd){ vec2 n=floor(x),f=fract(x),mg,mr; float md=8.,id=0.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j),c=mod(n+g,per)+sd,o=.08+.84*hash22(c),r=g+o-f; float d=dot(r,r); if(d<md){md=d;mr=r;mg=g;id=hash12(c+7.7);} }
  float d1=md; md=8.; for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){ vec2 g=mg+vec2(i,j),c=mod(n+g,per)+sd,r=g+.08+.84*hash22(c)-f; if(dot(mr-r,mr-r)>1e-5) md=min(md,dot(.5*(mr+r),normalize(r-mr))); }
  return vec3(sqrt(d1),md,id); }`;
const SKIN_BAKE = VOROP + /* glsl */`
void main(){ vec2 u=vUv,w=u+(tn(vec3(u*2.,.3)).rb-.5)*.05+(tn(vec3(u*6.,.6)).rb-.5)*.012;
  vec3 a=voroP(w*vec2(9.,13.),vec2(9.,13.),0.),b=voroP(w*vec2(27.,38.),vec2(27.,38.),50.),c=voroP(w*vec2(150.,150.),vec2(150.),200.);
  float f1=smoothstep(-.02,.30,a.y),f2=smoothstep(-.02,.30,b.y),e=smoothstep(0.,.10,c.y);
  float dome=1.-.35*a.x*a.x; float n=tn(vec3(u*9.,.1)).r-.5,n2=tn(vec3(u*31.,.7)).r-.5;
  float hh=.36*f1*dome+.12*f1*f2+.10*n+.05*n2+(e*.022+(c.z-.5)*.05)*(.4+.6*f1)+.06;
  gl_FragColor=vec4(hh,f1*(.6+.4*f2),c.z,e); }`;
export const SKIN = /* glsl */`uniform sampler2D tSkin;
vec2 swarp(vec2 q){ return q/6.+(tn(vec3(q*.031,.4)).rb-.5)*.35; }
float skinH(vec2 q,float l){ return textureLod(tSkin,swarp(q),l).r*.060; }          // mm
vec3 skinN(vec2 q,float fp,out vec4 t){ vec2 u=swarp(q); float l=max(log2(fp/(6./${BK}.)),0.),e=exp2(l)/${BK}.; t=textureLod(tSkin,u,l); float k=.060/(e*6.);
  return vec3((t.r-textureLod(tSkin,u+vec2(e,0),l).r)*k,1.,(t.r-textureLod(tSkin,u+vec2(0,e),l).r)*k); }
vec3 skinTone(vec3 l,vec4 t){ float m=tn(l*.05).r,r=tn(l*.017+.3).b; vec3 c=mix(vec3(.345,.225,.155),vec3(.455,.310,.220),smoothstep(.3,.7,m)); c=mix(c,vec3(.42,.215,.155),smoothstep(.45,.75,r)*.40); return c*(.84+.20*t.g); }`;

// ---- the tissue behind the cut, as height and colour. Micrometres; the quark is at 0,0.
const TISSUE = /* glsl */`uniform float uH0; uniform vec2 uTilt;
const vec2 C0=vec2(-4.,-1.),N0=vec2(-3.3,.6);
float lift(vec2 p){ vec2 q=vec2(p.x,-p.x)*.00070711; return ((skinH(q,3.5)-uH0)+dot(q,uTilt))*1000.*smoothstep(-14.,26.,p.y); } // living layers follow the furrows above them
float slope(float y){ return 1.+max(y-13.,0.)*.26; }
float squash(float y){ float t=max(y-13.,0.); return min(y,13.)+t+t*t*.13; }
// nearest cell: border distance, centre, id. Seed 0,0 is our own cell.
float cells(vec2 p,vec2 P,float jit,out vec2 ctr,out float id){ vec2 g0=floor((p-C0)/P+.5),mr=vec2(0),mg=g0; float md=1e9; id=0.;
  #define SEED(g) (C0+(vec2(g.x+.5*mod(g.y,2.),g.y)+(hash22(g+91.)-.5)*jit*step(.5,abs(g.x)+abs(g.y)))*P)
  for(int j=-1;j<=1;j++)for(int i=-2;i<=2;i++){ vec2 g=g0+vec2(i,j),s=SEED(g),r=s-p; float d=dot(r,r); if(d<md){md=d;mr=r;mg=g;id=hash12(g+3.3);} }
  ctr=p+mr; md=1e9; for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){ vec2 g=mg+vec2(i,j),s=SEED(g),r=s-p; if(dot(r-mr,r-mr)>1e-4) md=min(md,dot(.5*(mr+r),normalize(r-mr))); } if(mg==vec2(0)) id=.5; return md; }
float fib(vec2 p){ return ridge(tq(p,.021,.31).r); }
void nucleus(vec2 q,float R,float own,vec2 p,float px,inout vec3 c,inout float hh){ // q from the centre
  float a=atan(q.y,q.x),r=length(q),wob=own>.5?.03*sin(a*3.+1.)+.02*sin(a*5.):.10*sin(a*2.+R*9.)+.06*sin(a*3.+R*31.),nd=r-R*(1.+wob*.5); float in_=smoothstep(px,-px,nd);
  if(nd>1.2) return; float dome=sqrt(max(1.-r*r/(R*R),0.));
  float n1=tq(p,.13,.2+R).r,n2=tq(p,.21,.7).r,n3=tq(p,.55,.1).r,n4=tq(p,1.6,.5).r;
  float het=smoothstep(.50,.66,n1*.45+n2*.35+n3*.2+.20*smoothstep(-1.1,-.05,nd)); float web=ridge(tq(p,.33,.9).b)*.5+ridge(n4)*.5;
  vec3 nc=mix(vec3(.30,.22,.52),vec3(.105,.06,.29),het); nc*=.72+.55*web*web; float nh=1.5*dome+het*.30+(n3-.5)*.55+(web-.5)*.30+(n4-.5)*.22;
  vec2 no=q-vec2(R*.12,-R*.42)*(own>.5?vec2(-2.2,1.05):vec2(1)); float nl=length(no*vec2(1.,1.12))-R*.23*(1.+.12*sin(atan(no.y,no.x)*3.+1.)); float ni=smoothstep(.22,-.10,nl); nc=mix(nc,vec3(.34,.07,.26)*(.7+.6*n4),ni); nh+=ni*.55+ni*n4*.2;
  float env=exp(-pow(nd/.13,2.)); float pore=smoothstep(.25,.55,abs(fract(a*R/.62)-.5)*2.); nc=mix(nc,vec3(.62,.42,.72),env*.8*(.35+.65*pore)); nh+=env*.35*pore;
  c=mix(c,nc,in_+env*(1.-in_)); hh=mix(hh,nh-.25,smoothstep(.5,-.15,nd)); hh-=.9*exp(-pow((nd-.42)/.28,2.)); }
void tissue(vec2 p,float px,out vec3 c,out float hh,out float wet){
  p.y-=lift(p); float W1=tq(p,.0041,.15).r-.5,yj=-37.-17.*cos((p.x+14.)*.052+W1*4.)+W1*30.,e=p.y-yj; wet=.42;
  vec2 pw=p+(tq(p,.018,.8).rb-.5)*vec2(9.,6.)*smoothstep(12.,30.,length(p-C0));
  if(e<0.){ // dermis: woven collagen, with capillaries climbing into the papillae
    vec2 f=pw*mat2(.92,.39,-.39,.92); vec2 k=f+(tq(f,.006,.5).rb-.5)*60.; float s1=tn(vec3(k.x*.004,k.y*.050,.2)).r,s2=tn(vec3(k.y*.0045,k.x*.045,.8)).r,m=smoothstep(.40,.60,tq(f,.012,.3).b);
    float b=mix(ridge(s1),ridge(s2),m),fine=mix(tn(vec3(k.x*.02,k.y*.42,.4)).r,tn(vec3(k.y*.02,k.x*.42,.6)).r,m); hh=b*b*4.2+fine*1.3-3.; c=mix(vec3(.40,.13,.15),vec3(.86,.55,.50),b*b)*(.75+.5*fine);
    float jn=exp(e*.16); c=mix(c,vec3(.80,.48,.52),jn*.4);
    for(int i=0;i<7;i++){ vec2 o=vec2(float(i)*61.-196.+22.*hash11(float(i)+3.),0.); o.y=-37.-17.*cos((o.x+14.)*.052)-16.-26.*hash11(float(i)*3.7); vec2 q=p-o; float R=6.2+2.6*hash11(float(i)+9.),d=length(q*vec2(1.,.82))-R*(1.+.08*sin(atan(q.y,q.x)*3.+float(i)));
      float w=smoothstep(2.4,1.7,d); if(w>0.){ float lum=smoothstep(.2,-.3,d); vec3 wall=vec3(.78,.40,.44)*(.8+.4*tq(p,.3,.2).r); float wh=1.6-abs(d-.8)*.5; vec3 lc=vec3(.20,.03,.04); float lh=-5.; for(int k2=0;k2<4;k2++){ vec2 rc=(hash22(vec2(i,k2)+5.)-.5)*R*1.15; float an=hash12(vec2(k2,i))*3.; vec2 z=(q-rc)*mat2(cos(an),sin(an),-sin(an),cos(an)); float rr=length(z*vec2(1.,1.+1.4*hash12(vec2(i,k2)))); if(rr<3.6&&-d>.0){ float t=rr/3.6; lh=max(lh,-3.4+float(k2)*.7+1.3*sqrt(1.-t*t)*(1.-.75*exp(-t*t*7.))); lc=vec3(.62,.05,.045); } } c=mix(c,mix(wall,lc,lum),w); hh=mix(hh,mix(wh,lh,lum),w); } }
    vec2 fg=pw/vec2(46.,38.),fi=floor(fg); vec2 fo=(fi+.2+.6*hash22(fi+8.))*vec2(46.,38.); float an=.4+hash12(fi)*.8; vec2 fq=(pw-fo)*mat2(cos(an),sin(an),-sin(an),cos(an)); float fd=length(fq/vec2(7.5,1.7))-1.; if(hash12(fi+2.)<.6){ float w=smoothstep(.12,-.05,fd); c=mix(c,vec3(.17,.09,.33)*(.7+.6*tq(p,.5,.3).r),w); hh=mix(hh,1.2*(1.-fd*.6),w); }
  } else {
    float basal=smoothstep(15.,12.5,e),sc=smoothstep(28.,29.5,p.y+W1*5.); vec2 ctr; float id,k=1.,d;
    if(basal>.5){ vec2 b=vec2(pw.x+e*.12,e*.62-3.); d=cells(b,vec2(8.6,30.),.30,ctr,id); vec2 q=vec2(b.x-ctr.x,(e-6.4-2.*id)*.62); float mel=smoothstep(4.,10.,e)*.5+.5*tq(p,.4,.2).r; c=mix(vec3(.66,.27,.32),vec3(.20,.085,.04),smoothstep(.45,.85,mel)*.75); hh=1.7*sqrt(sat(d/3.6))+.5*tq(p,.55,.2).r-1.; d=min(d,e*.8); nucleus(q*1.18,3.3,0.,p,px,c,hh); }
    else { k=slope(pw.y); vec2 b=vec2(pw.x,squash(pw.y)); d=cells(b,vec2(30.,26.),.34,ctr,id); vec2 q=b-ctr; float own=float(id==.5&&length(p-C0)<22.); float ed=d/k*mix(1.,1.6,step(1.5,k));
      float th=atan(q.y,q.x),rr=length(q),n2=tq(p,.30,.2).r,n3=tq(p,.42,.6).r,n4=tq(p,1.3,.3).r;
      vec2 kf=q+(tq(p,.045,.5).rb-.5)*9.; float ker=ridge(tn(vec3(atan(kf.y,kf.x)*1.9,length(kf)*.022,.4)).r)*.6+ridge(tn(vec3(atan(kf.y,kf.x)*5.3,length(kf)*.05,.8)).r)*.4; ker=pow(ker,3.);
      c=mix(vec3(.60,.20,.27),vec3(.88,.47,.48),ker*.7+.3*n2)*(.80+.4*n3); hh=(1.9*sqrt(sat(ed/7.))-1.6)+ker*.55+n3*.45+(n4-.5)*.16;
      // mitochondria, vesicles, membranes near the nucleus
      vec2 nc=own>.5?p-N0:(q-(hash22(vec2(id*91.,id*17.))-.5)*4.); float nr=length(nc); if(k<2.2){ float sh=sin(nr*6.2+9.*tq(p,.055,.9).r+3.*tq(p,.2,.4).r)*.5+.5; float er=smoothstep(7.4,4.8,nr)*smoothstep(4.2,4.9,nr)*smoothstep(.45,.62,n2+.08); c=mix(c,vec3(.52,.19,.40)*(.7+.6*sh),er*.75); hh+=er*(sh-.4)*.17;
        for(int m=0;m<2;m++){ vec2 g=p/(m==0?2.7:1.25)+float(m)*13.,gi=floor(g); for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 o=gi+vec2(i,j),r=hash22(o+31.); if(r.x>(m==0?.52:.30)) continue; vec2 s=(o+.2+.6*hash22(o))*(m==0?2.7:1.25)-float(m)*13.*(m==0?2.7:1.25); vec2 z=p-s; float an=r.y*6.28; z*=mat2(cos(an),sin(an),-sin(an),cos(an));
            if(m==0){ z.y+=.16*sin(z.x*1.8+r.x*40.); float L=.55+.8*fract(r.x*37.); vec2 y=vec2(max(abs(z.x)-L,0.),z.y); float dd=length(y)-.29; float w=smoothstep(.06,-.05,dd)*step(5.2,nr)*step(1.3,ed); float cr=.5+.5*sin(z.x*17.+3.*sin(z.y*9.)); vec3 mc=mix(vec3(.82,.42,.20),vec3(.42,.13,.09),cr*.65*smoothstep(-.06,-.14,dd)); c=mix(c,mc,w); hh+=w*(.62*sqrt(sat(-dd/.29))+.1); hh-=.35*exp(-pow((dd-.08)/.08,2.))*step(5.2,nr); }
            else { float R=.10+.16*fract(r.x*53.),dd=length(z)-R; float w=smoothstep(.04,-.03,dd)*step(4.9,nr)*step(.9,ed); c=mix(c,mix(vec3(.93,.70,.55),vec3(.55,.30,.55),step(.6,r.y)),w*.85); hh+=w*(.30*sqrt(sat(-dd/R))); } } } }
      // membranes: a gap stitched by desmosomes
      float gap=smoothstep(.62,.18,ed),mem=exp(-pow((ed-.85)/.34,2.)); float st=smoothstep(.1,.75,sin((k<1.6?th*rr:p.x*k*.8)*2.6+n2*5.)); c=mix(c,vec3(.95,.66,.62),mem*.75); hh+=mem*.75; c=mix(c,mix(vec3(.22,.035,.06),vec3(.85,.50,.48),st),gap); hh-=gap*(2.4-1.9*st);
      if(k<3.4) nucleus(nc*mix(1.,.84,step(1.6,k)),own>.5?4.3:3.7+.9*id,own,p,px,c,hh); hh=mix(hh,hh*.45,step(1.5,k));
      float gr=smoothstep(14.,20.,p.y)*(1.-sc); if(gr>0.){ vec3 vg=voro(p*.95); float w=smoothstep(.36,.22,vg.x)*step(.38,vg.z)*gr; c=mix(c,vec3(.19,.10,.34),w*.9); hh+=w*.35; }
      if(sc>0.){ float dl=(p.y-28.+W1*5.),lay=dl/.92+(tn(vec3(p.x*.011,p.y*.004,.2)).r-.5)*5.+(tn(vec3(p.x*.05,p.y*.05,.6)).r-.5)*1.1,li=floor(lay),lf=fract(lay); float bx=(p.x+hash11(li)*37.)/34.,bf=abs(fract(bx)-.5)*2.; float lh=hash12(vec2(li,floor(bx))); float open=smoothstep(12.,17.,dl); vec3 kc=mix(vec3(.80,.50,.36),vec3(.93,.77,.56),lh)*(.75+.35*lf); float edg=smoothstep(.0,.22,lf)*smoothstep(1.,.84,lf); c=mix(c,kc*mix(.35,1.,edg)*mix(.7,1.,smoothstep(1.,.95,bf)),sc); hh=mix(hh,(lh-.5)*(1.3+2.5*open)+edg*.55-.2,sc); wet=mix(wet,.34,sc); } }
  }
  // the opening around the DNA we came from
  float o=length(p*vec2(1.,1.1))+(tq(p,.9,.4).r-.5)*.35; hh=mix(-.55+.25*o*o,hh,smoothstep(.30,1.15,o)); c*=mix(.55,1.,smoothstep(.15,.9,o));
}`;
const T1 = [-4, 0, 64], T2 = [0, -100, 512];

export async function build(ctx) {
  const { world, pipe } = ctx, r = pipe.renderer, R = rng(7);
  const tSkin = bake(r, BK, BK, SKIN_BAKE, { type: THREE.HalfFloatType, tiles: 2 });
  world.skinTex = tSkin; const cut = { value: 1 }, uH0 = { value: 0.03 }, HOME = () => [0, 0, 0], D = DEPTH * 1e6;

  // ---- the hand, and the finer skin around the notch, laid on the same surface
  const hg = await loadMesh(world, 'models/person_hand.mesh.gz'), H = hg.userData, toQ = new THREE.Matrix4().makeTranslation(H.centre[0] - H.origin[0], H.centre[1] - H.origin[1], H.centre[2] - H.origin[2]);
  const place = new THREE.Matrix4().makeTranslation(0, DEPTH, 0).multiply(FACING).multiply(toQ).multiply(new THREE.Matrix4().makeScale(H.scale, H.scale, H.scale)); // local units to metres from the quark
  const pos = hg.attributes.position, nor = hg.attributes.normal, P = new Float32Array(pos.count * 3), N = new Float32Array(pos.count * 3), v = V(), nm = new THREE.Matrix3().getNormalMatrix(place);
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(place).multiplyScalar(1000).toArray(P, i * 3); v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize().toArray(N, i * 3); }
  const ix = hg.index.array, near = []; for (let t = 0; t < ix.length; t += 3) { const [a, b, c] = [ix[t] * 3, ix[t + 1] * 3, ix[t + 2] * 3]; if (Math.min(Math.hypot(P[a], P[a + 2]), Math.hypot(P[b], P[b + 2]), Math.hypot(P[c], P[c + 2])) < 13 && N[a + 1] > 0.2) near.push([a, b, c]); }
  const onHand = (x, z) => { let best = null; for (const [a, b, c] of near) { const d = (P[b + 2] - P[c + 2]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 2] - P[c + 2]); if (!d) continue; const u = ((P[b + 2] - P[c + 2]) * (x - P[c]) + (P[c] - P[b]) * (z - P[c + 2])) / d, w = ((P[c + 2] - P[a + 2]) * (x - P[c]) + (P[a] - P[c]) * (z - P[c + 2])) / d, q = 1 - u - w; if (u < -1e-4 || w < -1e-4 || q < -1e-4) continue; const y = u * P[a + 1] + w * P[b + 1] + q * P[c + 1]; if (!best || y > best[0]) best = [y, u * N[a] + w * N[b] + q * N[c], u * N[a + 1] + w * N[b + 1] + q * N[c + 1], u * N[a + 2] + w * N[b + 2] + q * N[c + 2]]; } return best; };
  ctx.onHand = onHand; const y0 = onHand(0, 0)[0] - D / 1000; // small mismatch between vertex and triangle
  // The furrow height above our cell, read back once, so the cell stays exactly as deep as we say
  const one = new THREE.WebGLRenderTarget(1, 1, { type: pick(THREE.FloatType, THREE.UnsignedByteType) }), pr = new Pass(SKIN + pick('void main(){ gl_FragColor=vec4(skinH(vec2(0.),1.),0.,0.,1.); }', 'void main(){ float h=skinH(vec2(0.),1.)*8.*255.; gl_FragColor=vec4(floor(h)/255.,fract(h),0.,1.); }'), { tSkin: { value: tSkin } }), got = LITE ? new Uint8Array(4) : new Float32Array(4); pr.draw(r, one); r.readRenderTargetPixels(one, 0, 0, 1, 1, got); r.setRenderTarget(null); one.dispose(); uH0.value = LITE ? (got[0] + got[1] / 255) / 255 / 8 : got[0]; // in two bytes, as not every phone can draw to 32-bit floats
  const gx = (onHand(0.15, 0)[0] - onHand(-0.15, 0)[0]) / 0.3, gz = (onHand(0, 0.15)[0] - onHand(0, -0.15)[0]) / 0.3, uTilt = { value: new THREE.Vector2(gx, gz) };
  const section = ([x, y, s], N, what) => bake(r, N, N, SKIN + TISSUE + `void main(){ vec2 p=vec2(${x.toFixed(1)},${y.toFixed(1)})+(vUv-.5)*${s.toFixed(1)}; vec3 c; float hh,w; tissue(p,${(s / N * 0.8).toFixed(4)},c,hh,w); gl_FragColor=${what ? 'vec4(hh,0.,0.,1.)' : 'vec4(sqrt(sat(c)),w)'}; }`, { uniforms: { tSkin: { value: tSkin }, uH0, uTilt }, wrap: THREE.ClampToEdgeWrapping, ...(what ? { type: THREE.HalfFloatType, format: THREE.RedFormat } : {}), tiles: 6 });
  const tex = { tC1: { value: section(T1, S1, 0) }, tH1: { value: section(T1, S1, 1) }, tC2: { value: section(T2, S2, 0) }, tH2: { value: section(T2, S2, 1) }, tSkin: { value: tSkin } };
  const RM = 9.6, SEG = pick(360, 200), r0 = 0.0015, K = Math.exp(2 * Math.PI / SEG), rings = Math.ceil(Math.log(RM / r0) / Math.log(K)), pp = [], pn = [], pi = [];
  for (let i = 0; i <= rings; i++) for (let s = 0; s < SEG; s++) { const rr = i ? r0 * K ** (i - 1) * 1 : 0, a = s / SEG * Math.PI * 2, x = Math.cos(a) * Math.min(rr, RM), z = Math.sin(a) * Math.min(rr, RM), o = onHand(x, z) ?? [D / 1000 + y0, 0, 1, 0]; pp.push(x, o[0] - y0, z); pn.push(o[1], o[2], o[3]); if (i < rings) { const a0 = i * SEG + s, a1 = i * SEG + (s + 1) % SEG; pi.push(a0, a1, a0 + SEG, a1, a1 + SEG, a0 + SEG); } }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); pg.setAttribute('normal', new THREE.Float32BufferAttribute(pn, 3)); pg.setIndex(pi);
  const NOTCH = /* glsl */`uniform float uCut,uH0; bool inNotch(vec3 l){ vec2 b=vec2(${h}*(l.x-l.z),${h}*(l.x+l.z))*1000.; b=vec2(b.x,b.y-1000.*(1.-uCut)); return b.y>-.25*uCut&&b.y<1000.*uCut&&abs(b.x)<(205.+.10*b.y)*uCut; }`; // l in mm; x right, y toward the camera
  const patch = new THREE.Mesh(pg, material({
    lib: LIGHT + SKIN + NOTCH, uniforms: { ...tex, uCut: cut, uH0 }, cast: `varying vec3 vP,vN,vL; void main(){ if(inNotch(vL)) discard; gl_FragColor=vec4(1); }`,
    vert: `varying vec3 vP,vN,vL; void main(){ vec3 l=position; float r=length(l.xz),k=smoothstep(9.4,6.,r); float hh=skinH(l.xz,max(log2(r*.0175/(6./${BK}.)),0.)); vL=l; vN=normalize(normal); l+=vN*(hh-uH0)*k; vec4 w=modelMatrix*vec4(l,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    frag: `varying vec3 vP,vN,vL; void main(){ if(inNotch(vL)) discard; vec3 v=normalize(uCam-vP),n0=normalize(vN); float fp=length(fwidth(vL)); vec4 t; vec3 d=skinN(vL.xz,max(fp*.7,1e-5),t); float fine=smoothstep(.004,.0006,fp); vec3 q=vL*60.; d.xz+=fine*(vec2(tn(q*2.+.2).r,tn(q*2.+.7).r)-.5)*.30+fine*(vec2(tn(q*9.+.2).r,tn(q*9.+.7).r)-.5)*.16; vec3 n=normalize(n0+vec3(d.x,0.,d.z));
      vec3 c=skinTone(vL,t); c*=mix(1.,.86+.28*t.b,smoothstep(.02,.004,fp)); c=mix(c,vec3(.80,.60,.44),smoothstep(.012,.002,fp)*.45);
      Surf s=surf(n,v,c,mix(.40,.55,t.b)); s.ao=.35+.65*t.g; s.wrap=.25; s.sss=c*vec3(1.2,.6,.42)*.4; s.shadow=shadow(vP,n0); gl_FragColor=vec4(lit(s),1.); }`,
  })); world.add('skincell', patch, { unit: 1e-3, pos: HOME, min: 1e-6, max: 4, radius: 330 });

  const hand = new THREE.Mesh(hg, surface({
    head: SKIN + 'uniform mat4 uPl;', uniforms: { tSkin: tex.tSkin, uPl: { value: place } },
    cast: `uniform mat4 uPl; void main(){ vec3 q=(uPl*vec4(vL,1.)).xyz*1000.; if(length(q.xz)<9.35&&q.y>-6.) discard; gl_FragColor=vec4(1); }`,
    body: /* glsl */`vec3 q=(uPl*vec4(l,1.)).xyz*1000.; if(length(q.xz)<9.35&&q.y>-6.) discard; ${skinBody()}`,
  })), hw = new THREE.Group(); hand.matrixAutoUpdate = false; hand.matrix.copy(place); hw.add(hand);
  world.add('hand', hw, { unit: 1, pos: HOME, min: 0.004, max: 260, radius: 1 });

  // ---- the notch: back wall, ramp and sides, all sections through the same tissue
  const A = [], faces = [
    // [corners as (right, up, out) um, tissue axes origin..., normal, tangent, bitangent, map]
    { c: [[-215, -262, -0.25], [215, -262, -0.25], [215, D + 40, -0.25], [-215, D + 40, -0.25]], n: [0, 0, 1], x: [1, 0, 0], y: [0, 1, 0], m: p => [p[0], p[1]] },
    { c: [[-205, -262, 1000], [-205, -262, -0.25], [-205, D + 40, -0.25], [-305, D + 40, 1000]], n: [1, 0, 0.1], x: [0, 0, -1], y: [0, 1, 0], m: p => [-p[2] % 1000 * 0.24 + 90, p[1]] },
    { c: [[205, -262, -0.25], [205, -262, 1000], [305, D + 40, 1000], [205, D + 40, -0.25]], n: [-1, 0, 0.1], x: [0, 0, 1], y: [0, 1, 0], m: p => [p[2] * 0.24 - 160, p[1]] },
    { c: [[-305, D + 2, 1000], [305, D + 2, 1000], [205, -230, -0.25], [-205, -230, -0.25]], n: [0, 0.97, 0.23], x: [1, 0, 0], y: [0, 0.23, -0.97], m: p => [p[0] * 0.8, -335 + (1000 - p[2]) * 0.09] },
  ]; const at = { position: [], normal: [], tx: [], ty: [], tuv: [], id: [] }, fi = []; const S = 24;
  faces.forEach((f, k) => { const b = at.position.length / 3; for (let j = 0; j <= S; j++) for (let i = 0; i <= S; i++) { const u = i / S, w = j / S, p = [0, 1, 2].map(q => (f.c[0][q] * (1 - u) + f.c[1][q] * u) * (1 - w) + (f.c[3][q] * (1 - u) + f.c[2][q] * u) * w); at.position.push(...stage(...p)); at.normal.push(...stage(...f.n)); at.tx.push(...stage(...f.x)); at.ty.push(...stage(...f.y)); at.tuv.push(...f.m(p)); at.id.push(k); if (i < S && j < S) { const a = b + j * (S + 1) + i; fi.push(a, a + 1, a + S + 1, a + 1, a + S + 2, a + S + 1); } } });
  const wg = new THREE.BufferGeometry(); for (const k in at) wg.setAttribute(k, new THREE.Float32BufferAttribute(at[k], k === 'tuv' ? 2 : k === 'id' ? 1 : 3)); wg.setIndex(fi);
  const wu = { ...tex, uCut: cut, uH0, uBg: { value: V() }, uFog: { value: 0 } };
  const apex = stage(0, D, 1000), wall = new THREE.Mesh(wg, material({
    lib: LIGHT + SKIN, uniforms: wu, side: THREE.DoubleSide,
    vert: `attribute vec3 tx,ty; attribute vec2 tuv; attribute float id; uniform float uCut; varying vec3 vP,vN,vX,vY,vQ; varying vec2 vT; void main(){ vec3 ap=vec3(${apex.map(x => x.toFixed(3))}); vec3 l=mix(ap,position,uCut); vQ=l; vT=tuv+(id<.5?vec2(0.):vec2(0.))+vec2(0.,(1.-uCut)*(l.y-position.y)*0.); vT.y=id<2.5?mix(tuv.y,l.y,1.-step(.999,uCut)):tuv.y; vN=normal; vX=tx; vY=ty; vec4 w=modelMatrix*vec4(l,1.); vP=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    frag: /* glsl */`varying vec3 vP,vN,vX,vY,vQ; varying vec2 vT; uniform sampler2D tC1,tH1,tC2,tH2; uniform vec3 uBg; uniform float uFog,uH0;
    float l1,l2; float wt(vec2 p){ vec2 a=abs(p-vec2(${T1[0]}.,${T1[1]}.)); return smoothstep(31.,26.,max(a.x,a.y)); }
    float H1(vec2 u){ const vec2 k=vec2(.5,-.5)/${S1}.; float r=textureLod(tH1,u,l1).r; if(l1<.3) r= .25*(textureLod(tH1,u+k.xx,0.).r+textureLod(tH1,u+k.xy,0.).r+textureLod(tH1,u+k.yx,0.).r+textureLod(tH1,u+k.yy,0.).r); return r; }
    float H(vec2 p){ float w=wt(p),a=0.; if(w>0.) a=H1((p-vec2(${T1[0]}.,${T1[1]}.))/${T1[2]}.+.5); if(w<1.) a=mix(textureLod(tH2,(p-vec2(${T2[0]}.,${T2[1]}.))/${T2[2]}.+.5,l2).r,a,w); return a; }
    void main(){ vec3 q=vQ*.001; if(q.y>${(D / 1000).toFixed(4)}+dot(q.xz,vec2(${gx.toFixed(5)},${gz.toFixed(5)}))-uH0+skinH(q.xz,0.)) discard;
      vec3 v=normalize(uCam-vP),n0=normalize(vN),X=normalize(vX),Y=normalize(vY); vec3 tv=vec3(dot(v,X),dot(v,Y),max(dot(v,n0),.22)); float fp=max(length(dFdx(vT)),length(dFdy(vT))); l1=max(log2(fp/${(T1[2] / S1).toFixed(5)})-.4,0.); l2=max(log2(fp/${(T2[2] / S2).toFixed(5)})-.4,0.);
      vec2 p=vT; float top=2.6,bot=-4.2; vec2 dv=tv.xy/tv.z; float rel=smoothstep(1.2,.12,fp); if(rel>0.){ float j=ign(gl_FragCoord.xy),st=(top-bot)/22.,z=top-st*j,pz=top; vec2 pp=vT+dv*top; float ph=0.; for(int i=0;i<23;i++){ vec2 c=vT+dv*z; float hh=H(c); if(hh>z){ float a=hh-z,b=pz-ph; float t=b/(a+b+1e-4); p=mix(pp,c,t); break; } pp=c; pz=z; ph=hh; z-=st; p=c; } p=mix(vT,p,rel); }
      float e=max(fp*.8,.036),h0=H(p); vec3 g=vec3((h0-H(p+vec2(e,0)))/e,(h0-H(p+vec2(0,e)))/e,1.); 
      float w=wt(p); vec4 a=texture2D(tC2,(p-vec2(${T2[0]}.,${T2[1]}.))/${T2[2]}.+.5,-.5); if(w>0.) a=mix(a,texture2D(tC1,(p-vec2(${T1[0]}.,${T1[1]}.))/${T1[2]}.+.5,-.5),w); vec3 c=a.rgb*a.rgb;
      float fine=smoothstep(.03,.006,fp); if(fine>0.){ float k=tq(p,5.3,.2).r,k2=tq(p,19.7,.6).r; g.xy+=(vec2(k,k2)-.5)*fine*1.1; c*=mix(1.,.6+.5*k+.35*k2,fine); }
      float l1s=l1,l2s=l2; l1=max(l1,0.)+4.5; l2=max(l2,0.)+1.6; float b1=H(p); l1+=2.; l2+=2.; float b2=H(p); float ao=sat(1.-max(b1-h0,0.)*.42)*sat(1.-max(b2-h0,0.)*.24);
      vec3 n=normalize(X*g.x*.85+Y*g.y*.85+n0*g.z); Surf s=surf(n,v,c,a.a); s.ao=ao*ao; s.wrap=.3; s.sss=c*vec3(1.3,.7,.6)*.8*ao; s.shadow=shadow(vP+n0*max(h0,0.)*length(X)*0.,n0)*mix(.4,1.,ao);
      vec3 o=lit(s)*.95+pow(1.-sat(dot(n,v)),3.)*c*uAmbUp*.8; gl_FragColor=vec4(mix(o,uBg,uFog),1.); }`,
  }));
  world.add('skincell', wall, { unit: 1e-6, pos: HOME, min: 0.002, max: 3000, radius: 60, update: s => { cut.value = Math.max(1e-3, 1 - smooth(-2.95, -2.1, s.L)); wu.uFog.value = 1 - smooth(-7.6, -6.5, s.L); const b = ctx.mood.bgA; wu.uBg.value.set(b[0] * 0.5, b[1] * 0.5, b[2] * 0.5); } });

  // ---- fine body hair
  const tris = []; for (let t = 0; t < ix.length; t += 3) { const a = ix[t] * 3; if (N[a + 1] > 0.45 && hg.attributes.tint.getZ(ix[t]) < 0.62) tris.push(t); }
  const RV = stage(1, 0, 0), BV = stage(0, 0, 1), NH = pick(900, 500), iR = new Float32Array(NH * 4), iD = new Float32Array(NH * 4), dir = V(...stage(-0.6, 0, -0.45)).normalize(); for (let i = 0; i < NH; i++) { let x, y, z, n; if (i < 60) { const a = R() * 6.28, q = 0.75 + 6.5 * Math.sqrt(R()); x = Math.cos(a) * q; z = Math.sin(a) * q; const o = onHand(x, z); y = o[0] - y0 + 0.005; n = o.slice(1); const a2 = x * RV[0] + z * RV[2], b2 = x * BV[0] + z * BV[2]; if (b2 > 0.1 && b2 < 3.6 && a2 > -1.2 && a2 < 4.2) x = 99; /* none between us and the tardigrade */ } else { const t = tris[Math.floor(R() * tris.length)], a = ix[t] * 3; x = P[a]; y = P[a + 1] - y0; z = P[a + 2]; n = [N[a], N[a + 1], N[a + 2]]; if (Math.hypot(x, z) < 7.5) x = 99; } iR.set([x, y - 0.02, z, 0.008 + 0.007 * R()], i * 4); const j = V(R() - 0.5, 0.15, R() - 0.5).multiplyScalar(0.7).add(dir); j.addScaledVector(V(...n), -j.dot(V(...n)) + 0.36 + 0.25 * R()).normalize(); iD.set([j.x, j.y, j.z, 2.2 + 4.6 * R() * R() + 1.5 * R()], i * 4); }
  const tube = new THREE.CylinderGeometry(1, 1, 1, 7, 14, true); tube.translate(0, 0.5, 0); const vg = new THREE.InstancedBufferGeometry(); vg.index = tube.index; for (const k of ['position', 'normal']) vg.setAttribute(k, tube.attributes[k]); vg.setAttribute('iR', new THREE.InstancedBufferAttribute(iR, 4)); vg.setAttribute('iD', new THREE.InstancedBufferAttribute(iD, 4)); vg.instanceCount = NH;
  const vel = new THREE.Mesh(vg, material({ lib: LIGHT, cast: true, alphaToCoverage: true,
    vert: `attribute vec4 iR,iD; varying vec3 vP,vN; varying float vA; void main(){ float t=position.y,r=iR.w*(1.-.9*t*t); float k=length(modelMatrix[0].xyz); float px=uPx*.5/k; vA=min(1.,r/px); r=max(r,px*step(.5,1.)); vec3 d=normalize(iD.xyz),dn=normalize(d-vec3(0,.85,0)*t*.9),s=normalize(cross(d,vec3(.2,1.,.1))),u=cross(s,dn); vec3 p=iR.xyz+(d*t-vec3(0,1,0)*t*t*.34)*iD.w; vec3 n=s*position.x+u*position.z; p+=n*r; vec4 w=modelMatrix*vec4(p,1.); vP=w.xyz; vN=n; gl_Position=projectionMatrix*viewMatrix*w; if(iR.x>90.) gl_Position=vec4(2,2,2,1); }`,
    frag: `varying vec3 vP,vN; varying float vA; void main(){ vec3 v=normalize(uCam-vP); Surf s=surf(normalize(vN),v,vec3(.42,.27,.14),.35); s.wrap=.5; s.sss=vec3(.9,.55,.28); s.shadow=shadow(vP,vN); gl_FragColor=vec4(lit(s),vA); }` }));
  world.add('hand', vel, { unit: 1e-3, pos: HOME, min: 0.12, max: 900, radius: 1 });
}
/** Skin for whole-body parts: q is millimetres from the quark. */
export function skinBody() { return /* glsl */`float fp=length(fwidth(q)); vec3 w=pow(abs(n),vec3(4.)); w/=w.x+w.y+w.z; vec4 t1,t2,t3; vec3 a=skinN(q.xz,max(fp,1e-5),t1),b=skinN(q.zy,max(fp,1e-5),t2),c3=skinN(q.xy,max(fp,1e-5),t3); vec4 t=t1*w.y+t2*w.x+t3*w.z; n=normalize(n+vec3(a.x,0.,a.z)*w.y+vec3(0.,b.z,b.x)*w.x+vec3(c3.x,c3.z,0.)*w.z);
  s.n=n; s.alb=skinTone(q,t); s.rough=.44; s.ao=ao*(.45+.55*t.g); s.wrap=.22; s.sss=s.alb*vec3(1.2,.58,.40)*(.55-.3*thick);`; }
