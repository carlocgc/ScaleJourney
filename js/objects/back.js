// Everything at infinity, and the ground: the micro-world haze, the sky, the Milky Way, real stars, and one
// Earth, ray-traced from sand grains at our feet to a blue dot. One shader, so there is never a swap.
import * as THREE from '../../vendor/three.module.js';
import { material, U, Pass } from '../render/pipeline.js';
import { VERT_SCREEN, LIGHT } from '../render/glsl.js';
import { ATMO } from '../render/atmo.js';
import { surface } from '../render/mesh.js';
import * as A from '../astro.js';
import { GROUND_Y } from '../shots.js';
import { CAM_DIST, smooth } from '../engine.js';
import { pick } from '../quality.js';

const V = (...a) => new THREE.Vector3(...a);
export const B = { // camera rays, shared by every full-screen shader
  uBasis: { value: new THREE.Matrix3() }, uSun: { value: V(...A.SUN_DIR) }, uUpC: { value: V(0, 1, 0) }, uH0: { value: 0 },
  uCamM: { value: V() }, uIcrs: { value: new THREE.Matrix3().set(...A.ICRS_AXES.flat()) }, uFar: { value: 0 },
};
export const RAY = /* glsl */`uniform mat3 uBasis;
vec3 ray(vec2 uv){ return normalize(uBasis*vec3(uv.x-.5,(uv.y-.5)/uAspect,${(-CAM_DIST).toFixed(5)})); }
uniform mat4 uVP; float depthOf(vec3 p){ vec4 c=uVP*vec4(p,1.); return c.z/c.w*.5+.5; }`;
B.uVP = { value: new THREE.Matrix4() };

export async function build(ctx) {
  const { world, pipe, J } = ctx, quad = (mat, scene, order = 0) => { const m = new THREE.Mesh(Pass.quad, mat); m.frustumCulled = false; m.renderOrder = order; pipe.scenes[scene].add(m); return m; };
  const T = (n, o) => world.tex(`tex/${n}.webp`, o), wrap = { repeat: true };

  // ---- sky and haze
  const sky = quad(material({
    vert: VERT_SCREEN, lib: RAY + ATMO, depthTest: false, depthWrite: false,
    uniforms: { ...B, uA: { value: V() }, uB2: { value: V() }, uTex: { value: 0 }, uSky: { value: 0 }, uSpace: { value: 0 }, uMW: { value: T('milkyway', wrap) }, uMWg: { value: 1 }, uDrift: { value: V() }, uMode: { value: V() } },
    frag: /* glsl */`varying vec2 vUv; uniform vec3 uA,uB2,uDrift,uMode; uniform float uTex,uSky,uSpace,uMWg; uniform sampler2D uMW; uniform mat3 uIcrs;
    void main(){ vec3 rd=ray(vUv),c=vec3(0);
      if(uTex>.001){ vec2 q=(vUv-.5)*vec2(1.,1./uAspect); vec3 w=vec3(q*1.3,0.)+uDrift;
        float n=tn(w*.35).r*.6+tn(w*.8+.3).b*.4, m=tn(w*.17+.5).b; float g=exp(-dot(q-vec2(-.12,.2),q-vec2(-.12,.2))*5.);
        vec3 h=mix(uB2,uA,sat(g*.85+.25*(n-.5)*2.+.12))*(.55+.9*smoothstep(.3,.75,n*.6+m*.4));
        // far, out-of-focus matter: soft discs that slide slowly behind the subject
        float bo=0.; for(int k=0;k<3;k++){ float s=4.5+float(k)*3.; vec2 x=q*s+uDrift.xy*s*.8+float(k)*7.3,i=floor(x),f=fract(x); for(int a=-1;a<=1;a++)for(int b=-1;b<=1;b++){ vec2 o=vec2(a,b),r=hash22(i+o); float R=.22+.3*r.x,d=length(o+.15+.7*r-f); bo+=smoothstep(R,R*.82,d)*(.35+.65*smoothstep(.0,R,d))*step(.62,r.y)*(.5+.5*r.x); } }
        c+=(h+uA*bo*.16*(1.-uMode.x))*uTex; }
      if(uSpace>.001){ vec3 e=rd*uIcrs; vec2 uv=vec2(.5-atan(e.y,e.x)/6.28318,.5+asin(clamp(e.z,-1.,1.))/PI); uv.x=fract(uv.x); vec2 gx=dFdx(uv),gy=dFdy(uv); if(abs(gx.x)>.5||abs(gy.x)>.5){gx=vec2(.0002);gy=vec2(.0002);} vec3 m=textureGrad(uMW,uv,gx,gy).rgb; m=max(m*m-.010,0.); c+=m*uMWg*uSpace; }
      if(uSky>.001){ float mu=dot(rd,uUpC); Air a=air(rd,1e6,.5,20); c=c*mix(vec3(1),a.T,uSky)+a.L*uSky; float sd=dot(rd,uSun); c+=a.T*uSky*vec3(60,54,46)*smoothstep(.99998,.999992,sd)*step(uH0,400.); }
      gl_FragColor=vec4(c,1.); }`,
  }), 'back', -10);

  // ---- real stars: HYG catalogue, true positions, brightness from their distance to the camera
  const raw = new Float32Array(await world.bin('data/stars.bin.gz')), N = raw.length / 5, sg = new THREE.InstancedBufferGeometry(); sg.setAttribute('position', Pass.quad.attributes.position); sg.index = Pass.quad.index;
  const ib = new THREE.InstancedInterleavedBuffer(raw, 5); sg.setAttribute('iP', new THREE.InterleavedBufferAttribute(ib, 3, 0)); sg.setAttribute('iM', new THREE.InterleavedBufferAttribute(ib, 2, 3)); sg.instanceCount = N;
  const stars = new THREE.Mesh(sg, material({
    transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, uniforms: { ...B, uC: { value: V() }, uGain: { value: 0 }, uWpc: { value: 0 }, uLimit: { value: 7 } },
    vert: /* glsl */`attribute vec3 iP; attribute vec2 iM; uniform vec3 uC; uniform mat3 uIcrs; uniform float uGain,uWpc,uLimit; varying vec3 vC; varying vec2 vQ; varying float vI;
    vec3 bv(float b){ float T=4600.*(1./(.92*b+1.7)+1./(.92*b+.62)); vec3 a=vec3(1.,.61,.28),w=vec3(1.,.93,.84),c=vec3(.62,.74,1.); return T<5800.?mix(a,w,sat((T-2800.)/3000.)):mix(w,c,sat((T-5800.)/7000.)); }
    void main(){ vec3 r=uIcrs*iP-uC; float d=max(length(r),1e-5); vec3 dir=r/d; float m=iM.x+5.*log(max(d,1e-4)/10.)/log(10.)-uGain;
      float f=pow(10.,-.4*(m-2.2)); float px=1.05*uPxr,I=f; float R=px*(1.+min(2.4,pow(f,.30))); vI=min(I*1.6,18.)/(1.+min(6.,f*.35)); vC=bv(iM.y); vQ=position.xy*3.; if(m>uLimit){ gl_Position=vec4(2,2,2,1); return; } vI*=smoothstep(uLimit,uLimit-1.2,m);
      vec4 c=projectionMatrix*viewMatrix*vec4(uCam+dir*3000.,1.); if(c.w<=0.){ gl_Position=vec4(2,2,2,1); return; } gl_Position=vec4(c.xy/c.w+position.xy*3.*R*2.*uPx*vec2(1.,uAspect),0.,1.); }`,
    frag: `varying vec3 vC; varying vec2 vQ; varying float vI; void main(){ float r=dot(vQ,vQ); gl_FragColor=vec4(vC*vI*(exp(-r*1.6)+.02*exp(-r*.35)),1.); }`,
  })); stars.frustumCulled = false; stars.renderOrder = 5; pipe.scenes.back.add(stars);

  // ---- the Earth, ground to globe
  const tiles = { 14: [30.05008, 31.04736, 29.89781, 31.22314], 12: [30.29702, 30.76172, 29.68805, 31.46484], 9: [32.54681, 28.125, 27.68353, 33.75], 7: [38.82259, 19.6875, 19.31114, 42.1875] };
  const lonE = A.GIZA.lon + 242 / (111320 * Math.cos(A.GIZA.lat * Math.PI / 180)), lat = A.GIZA.lat * Math.PI / 180; // we stand 242 m east of the pyramid's centre
  const merc = d => Math.log(Math.tan(Math.PI / 4 + d * Math.PI / 360)), box = z => { const [n, w, s, e] = tiles[z]; return new THREE.Vector4(w * Math.PI / 180, merc(s), 1 / ((e - w) * Math.PI / 180), 1 / (merc(n) - merc(s))); };
  // rows: world direction -> Earth-fixed (toward lon 0, toward lon 90E, north)
  const E = [Math.cos(lat), Math.sin(lat), 0], lon = lonE * Math.PI / 180, cl = Math.cos(lon), sl = Math.sin(lon);
  const east = [-sl, cl, 0], up = [E[0] * cl, E[0] * sl, E[1]], north = [-E[1] * cl, -E[1] * sl, E[0]];
  const toGeo = new THREE.Matrix3().set(east[0], up[0], -north[0], east[1], up[1], -north[1], east[2], up[2], -north[2]);
  const earth = new THREE.Mesh(Pass.quad, material({
    vert: VERT_SCREEN, lib: LIGHT + RAY + ATMO, side: THREE.DoubleSide, transparent: false,
    uniforms: { ...B, uGeo: { value: toGeo }, tE: { value: T('earth', wrap) }, tN: { value: T('earth_night', wrap) }, tC: { value: T('earth_cloud', { ...wrap, srgb: false }) }, t14: { value: T('giza14') }, t12: { value: T('giza12') }, t9: { value: T('giza9') }, t7: { value: T('giza7') },
      b14: { value: box(14) }, b12: { value: box(12) }, b9: { value: box(9) }, b7: { value: box(7) }, uCloud: { value: 0 }, uFade: { value: 1 } },
    frag: /* glsl */`varying vec2 vUv; uniform mat3 uGeo; uniform sampler2D tE,tN,tC,t14,t12,t9,t7; uniform vec4 b14,b12,b9,b7; uniform vec3 uCamM; uniform float uCloud,uFade;
    vec3 tile(sampler2D t,vec4 b,vec2 m,vec3 c,float soft,float fp){ vec2 uv=(m-b.xy)*b.zw; vec2 e=min(uv,1.-uv); float w=smoothstep(0.,soft,min(e.x,e.y)); if(w<=0.) return c; vec2 gx=dFdx(m)*b.zw,gy=dFdy(m)*b.zw; vec3 k=fp<4.7e-7||max(length(gx),length(gy))>.2?textureLod(t,uv,log2(max(fp*b.z*${pick(2048, 1024)}.,1.))).rgb:textureGrad(t,uv,gx,gy).rgb; return mix(c,k,w); }
    float dune(vec2 p,float fp){ float h=0.; // metres; each octave leaves once it is finer than a pixel
      float a; vec2 w=p; 
      a=smoothstep(8.,2.,fp); if(a>0.) h+=a*(tnl(vec3(p*.012,.3),0.).r-.5)*2.2;
      a=smoothstep(1.2,.3,fp); if(a>0.) h+=a*(tnl(vec3(p*.09,.7),0.).r-.5)*.34;
      a=smoothstep(.10,.03,fp); if(a>0.){ vec2 q=p+(tnl(vec3(p*.35,.1),0.).rb-.5)*.5; h+=a*.0055*(1.-abs(sin(q.x*17.+q.y*31.)))*smoothstep(.35,.6,tnl(vec3(p*.12,.9),0.).r); }
      a=smoothstep(.05,.012,fp); if(a>0.) h+=a*(tnl(vec3(p*1.3,.2),0.).r-.5)*.035;
      a=smoothstep(.02,.005,fp); if(a>0.) h+=a*(tnl(vec3(p*6.,.5),0.).r-.5)*.008+a*.010*smoothstep(.22,.05,tnl(vec3(p*2.1,.35),0.).g);
      a=smoothstep(.004,.001,fp); if(a>0.) h+=a*(tnl(vec3(p*34.,.5),0.).a-.5)*.0016;
      return h; }
    void main(){ vec3 rd=ray(vUv); float mu=dot(rd,uUpC),t=hitR(mu,0.); if(t<0.||uFade<=.003) discard;
      vec3 pf=uCam+rd*(t*1000./uW); float far=length(pf-uCam); gl_FragDepth=far>5900.?.9999999:clamp(depthOf(pf),0.,.9999999);
      vec3 P=uCamM+rd*(t*1000.);                                  // metres from the origin
      vec3 N=normalize((RE+uH0)*uUpC+rd*t); float grz=max(-dot(rd,N),.02),fp=t*1000.*uPx*.389/sqrt(grz); // pixel footprint, metres
      vec3 g=uGeo*N; float la=asin(clamp(g.z,-1.,1.)),lo=atan(g.y,g.x); vec2 ll=vec2(lo/6.283185+.5,la/PI+.5); vec2 m=vec2(lo,log(tan(PI*.25+la*.5))); float fr=fp/6.371e6;
      float lod=log2(max(fr/6.283*${pick(8192, 3072)}.,1.)); vec3 base=textureLod(tE,ll,lod).rgb; vec3 c=base;
      float ocean=smoothstep(.0,.02,base.b-base.r*1.12)*smoothstep(.30,.12,base.g);
      c=tile(t7,b7,m,c,.18,fr); c=tile(t9,b9,m,c,.14,fr); c=tile(t12,b12,m,c,.15,fr); c=tile(t14,b14,m,c,.2,fr);
      float sea=mix(ocean,smoothstep(-.005,.02,c.b-c.r*1.15)*smoothstep(.2,.08,c.r),smoothstep(.75,.95,dot(g,uGeo*vec3(0,1,0))));
      vec3 deep=vec3(.006,.022,.052); c=mix(c,mix(deep,c,.30),sea*.85);
      // the plateau itself: sand, chips of limestone, and a height field you can graze with light
      float nearW=smoothstep(9.,.5,fp)*smoothstep(1400.,500.,length(P.xz)); vec3 n=N; float ao=1.;
      if(nearW>0.){ vec2 q=P.xz; float e=max(fp*.7,.0006),h=dune(q,fp); vec2 d=vec2(dune(q+vec2(e,0),fp)-h,dune(q+vec2(0,e),fp)-h)/e; n=normalize(vec3(-d.x,1.,-d.y)*nearW+N*(1.-nearW));
        vec3 sand=mix(vec3(.62,.47,.31),vec3(.76,.62,.44),tn(vec3(q*.05,.4)).r)*(.86+.28*tn(vec3(q*1.7,.8)).r); float chip=smoothstep(.62,.72,tn(vec3(q*.21,.6)).b+.12*(tn(vec3(q*3.,.1)).r-.5)); sand=mix(sand,vec3(.72,.66,.55)*(.8+.4*tn(vec3(q*4.,.3)).a),chip*.55);
        if(fp<.003){ float gr=hash12(floor(q*900.)); sand*=mix(1.,.72+.56*gr,smoothstep(.003,.0006,fp)); }
        c=mix(c,sand*sand*1.25,nearW*.92); ao=mix(1.,.72+.28*smoothstep(-.02,.03,h),nearW*.6); }
      if(fp<90.){ vec2 q=P.xz; float near2=smoothstep(90.,30.,fp)*(1.-nearW)*(1.-sea); float lf=log2(max(fp,.01)*128.)-.6; float o1=smoothstep(26.,7.,fp),o2=smoothstep(6.,1.6,fp),o3=smoothstep(1.2,.3,fp); /* each octave leaves before its repeat shows */ float r0=tql(q,.00031,.55,max(lf-11.6,0.)).r-.5,r1=tql(q,.0019,.3,max(lf-9.,0.)).r-.5,r2=tql(q,.0113,.7,max(lf-6.5,0.)).b-.5,r3=tql(q,.057,.1,max(lf-4.2,0.)).r-.5; c*=1.+near2*(r0*.8+r1*.9*o1+r2*1.1*o2+r3*1.4*o3); c=mix(c,vec3(dot(c,vec3(.3,.55,.15)))*vec3(1.12,1.,.82),near2*.22);
        float e=max(fp*1.5,1.5); vec3 hq; for(int k=0;k<3;k++){ vec2 w=q+vec2(k==1?e:0.,k==2?e:0.); hq[k]=tql(w,.00031,.55,max(lf-11.6,0.)).r*150.+o1*(tql(w,.0019,.3,max(lf-9.,0.)).r*30.+ridge(tql(w,.0027,.9,max(lf-8.5,0.)).r)*9.)+o2*tql(w,.0113,.7,max(lf-6.5,0.)).b*5.+o3*tql(w,.057,.1,max(lf-4.2,0.)).r*1.1; }
        n=normalize(n-near2*(1.-smoothstep(.02,.10,c.g-c.r))*vec3(hq.y-hq.x,0.,hq.z-hq.x)/e*.8); } // low relief the photograph is too coarse to hold
      if(nearW<=0.&&fp<4000.){ float r=(tn(vec3(m*900.,.2)).r-.5)*.5+(tn(vec3(m*3800.,.6)).r-.5)*.35; c*=1.+r*.32*smoothstep(4000.,900.,fp)*(1.-sea); }
      vec3 v=-rd; float cs=dot(N,uSun),day=smoothstep(-.12,.12,cs); vec3 sT=sunT(.05,cs)*step(-.2,cs);
      Surf s=surf(n,v,c,mix(.95,.22,sea)); s.f0=mix(.03,.02,sea); s.ao=ao; float nl=max(dot(n,uSun),0.); vec3 h=normalize(uSun+v); float nh=max(dot(n,h),0.);
      float sh=shadow(pf,vec3(0,1,0));
      // clouds: real cover, with procedural edges where the map runs out of pixels
      float cl=0.,cshade=0.; if(uCloud>.001){ vec2 w=vec2(tn(vec3(ll*vec2(140,70),.1)).r,tn(vec3(ll*vec2(140,70),.6)).b)-.5; vec2 cu=ll+w*.0016; float k=textureLod(tC,cu,max(lod-1.,0.)).r; k+=(tn(vec3(ll*vec2(420,210),.3)).r-.5)*.30*smoothstep(.03,.4,k)*smoothstep(30000.,2000.,fp); float clear=smoothstep(.9975,.9992,dot(g,uGeo*vec3(0,1,0)))*.92; cl=smoothstep(.10,.85,k)*(1.-clear)*uCloud;
        vec3 sg=uGeo*uSun; vec2 so=vec2(dot(sg,normalize(vec3(-g.y,g.x,0.))),dot(sg,cross(g,normalize(vec3(-g.y,g.x,0.)))))*vec2(1./max(cos(la),.2),2.)/6.283*.0016/max(cs,.15); cshade=smoothstep(.12,.9,textureLod(tC,ll+so,max(lod-1.,0.)).r)*(1.-clear)*uCloud; }
      vec3 amb=mix(vec3(.10,.15,.24),vec3(.12,.17,.27),1.)*day*(.35+.65*sat(cs*2.+.3));
      vec3 col=c*(sT*nl*sh*4.6*(1.-cshade*.55)+amb*ao*(1.+.5*nearW*(1.-n.y)))+nearW*c*vec3(.30,.20,.11)*(1.-sat(n.y))*day;
      float rough=mix(.9,mix(.20,.34,smoothstep(100.,20000.,fp)),sea),a2=rough*rough*rough*rough; col+=sea*sT*nl*4.6*sh*a2/(PI*pow(nh*nh*(a2-1.)+1.,2.))*.25*.05*(1.-cshade); 
      col+=sea*vec3(.05,.08,.13)*pow(1.-sat(dot(n,v)),4.)*day;
      vec3 cloud=vec3(1.)*(sT*max(cs,0.)*3.9*(.72+.28*sat(1.-cl))+vec3(.16,.2,.28)*day); col=mix(col,cloud,cl*.93);
      col+=textureLod(tN,ll,max(lod-1.,0.)).rgb*vec3(1.,.72,.42)*smoothstep(.06,-.10,cs)*2.6*(1.-cl*.8);
      Air a=air(rd,t,.5,14); col=col*a.T+a.L*mix(1.,.78,smoothstep(30.,400.,uH0));
      gl_FragColor=vec4(col,1.); }`,
  }));
  earth.frustumCulled = false; earth.renderOrder = -5; earth.userData.noShadow = true; pipe.scenes.main.add(earth);
  const limb = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), material({ // the glow above the horizon, against black
    transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.BackSide, depthWrite: false, uniforms: B, lib: ATMO,
    vert: `varying vec3 vW; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
    frag: `varying vec3 vW; void main(){ vec3 rd=normalize(vW-uCam); if(hitR(dot(rd,uUpC),0.)>0.) discard; Air a=air(rd,1e9,.5,24); gl_FragColor=vec4(a.L,1.); }`,
  })); limb.visible = false; pipe.scenes.main.add(limb);

  const s = sky.material.uniforms, st = stars.material.uniforms, eu = earth.material.uniforms; let acc = [0, 0, 0];
  ctx.onFrame.push((pose, dt) => {
    const m = ctx.mood, [r, u, b] = pose.B, W = pose.W; B.uBasis.value.set(r[0], u[0], b[0], r[1], u[1], b[1], r[2], u[2], b[2]);
    B.uVP.value.multiplyMatrices(pipe.camera.projectionMatrix, pipe.camera.matrixWorldInverse);
    const cam = [0, 1, 2].map(i => pose.C[i] + b[i] * CAM_DIST * W); B.uCamM.value.set(...cam); // camera in metres
    const c = [cam[0], cam[1] - GROUND_Y + A.R_EARTH, cam[2]], rad = Math.hypot(...c), flat = cam[1] - GROUND_Y + (cam[0] ** 2 + cam[2] ** 2) / (rad + c[1]);
    B.uUpC.value.set(c[0] / rad, c[1] / rad, c[2] / rad); B.uH0.value = Math.max(1e-6, flat / 1000);
    s.uA.value.set(...m.bgA); s.uB2.value.set(...m.bgB); s.uTex.value = m.bgTex; s.uSky.value = pose.L < 7.6 ? m.sky : 0; s.uSpace.value = m.space; s.uMWg.value = 0.42 * (1 - smooth(18.6, 20.4, pose.L)); s.uMode.value.x = smooth(-9.4, -10.4, pose.L) || (pose.L < -10.4 ? 1 : 0);
    s.uDrift.value.set(pose.L * 0.16 + pose.t * 0.004, pose.L * 0.05, pose.t * 0.006);
    sky.visible = true;
    // stars are seen from where the camera really is, until the Galaxy itself takes over
    const pc = A.PC; st.uC.value.set(...A.sub(cam, A.SUN_POS).map(v => v / pc)); st.uWpc.value = W / pc;
    st.uGain.value = Math.max(0, (pose.L - 16.9)) * 3.1; st.uLimit.value = 6.4 + smooth(6, 9, pose.L) * 0.8; stars.visible = m.space > 0.02 && pose.L < 21; 
    st.uGain.value -= smooth(18.2, 19.4, pose.L) * 2.6 + (1 - m.space) * 6 + smooth(19.6, 20.9, pose.L) * 9;
    earth.visible = pose.L > -2.6 && pose.L < 10.6; eu.uCloud.value = smooth(4.3, 5.6, pose.L);
    const RW = A.R_EARTH / W; limb.visible = pose.L > 6.55 && pose.L < 10.6; if (limb.visible) { const f = J.toFrame(A.EARTH_CENTRE, pose), k = RW * 1.0175; for (let i = 0; i < 3; i++) limb.position.setComponent(i, r[i] * f[0] + u[i] * f[1] + b[i] * f[2]); limb.scale.setScalar(k); }
  });
}
