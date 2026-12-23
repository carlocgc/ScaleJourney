// Shared GLSL. Everything works in "frame units": 1 = the width of the view.
import { pick } from '../quality.js';

export const COMMON = /* glsl */`
precision highp float; precision highp sampler3D; precision highp sampler2D;
#define PI 3.14159265359
#define sat(x) clamp(x, 0.0, 1.0)
uniform float uTime, uFilm, uL, uW, uPx, uPxr, uAspect;
uniform vec2 uRes;
uniform vec3 uCam;                       // camera position, frame units, world axes
uniform vec3 uKeyDir, uKeyCol, uAmbUp, uAmbDn, uRim;
uniform sampler3D uNoise;
uniform vec4 uHole; // a black hole on screen: centre, radius, strength. Light added later must not fill its shadow
float hash11(float p){ p = fract(p*.1031); p *= p+33.33; p *= p+p; return fract(p); }
float hash12(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float hash13(vec3 p){ p = fract(p*.1031); p += dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
vec2 hash22(vec2 p){ vec3 q = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q += dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
vec3 hash33(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
vec3 hash31(float p){ vec3 q = fract(vec3(p)*vec3(.1031,.1030,.0973)); q += dot(q,q.yzx+33.33); return fract((q.xxy+q.yzz)*q.zyx); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float ignT(vec2 p){ return fract(ign(p)+uTime*7.3); }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
float smin(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return min(a,b)-h*h*k*.25; }
float smax(float a,float b,float k){ return -smin(-a,-b,k); }
float remap(float v,float a,float b,float c,float d){ return c+(v-a)/(b-a)*(d-c); }
// uNoise: r perlin fbm, g worley, b perlin fbm (second seed), a fine worley. All tile at 1, all 0..1.
vec4 tn(vec3 p){ return texture(uNoise,p); }
// An irrational slice through the tile never repeats on a plane
vec4 tq(vec2 p,float k,float s){ return texture(uNoise,vec3(dot(p,vec2(.8018,.3617)),dot(p,vec2(-.4811,.7683)),dot(p,vec2(.3527,-.5281)))*k+s); }
vec4 tql(vec2 p,float k,float s,float l){ return textureLod(uNoise,vec3(dot(p,vec2(.8018,.3617)),dot(p,vec2(-.4811,.7683)),dot(p,vec2(.3527,-.5281)))*k+s,l); }
vec4 tnl(vec3 p,float l){ return textureLod(uNoise,p,l); }
float fbmT(vec3 p){ return tn(p).r*.55+tn(p*2.03+.37).r*.27+tn(p*4.11+.71).r*.18; }
float ridge(float n){ return 1.-abs(n*2.-1.); }
// Gradient noise with no texture, for patterns that must stay crisp at any zoom
float gn(vec3 p){ vec3 i=floor(p),f=fract(p),u=f*f*f*(f*(f*6.-15.)+10.);
  #define G(o) dot(hash33(i+o)*2.-1.,f-o)
  return mix(mix(mix(G(vec3(0,0,0)),G(vec3(1,0,0)),u.x),mix(G(vec3(0,1,0)),G(vec3(1,1,0)),u.x),u.y),
             mix(mix(G(vec3(0,0,1)),G(vec3(1,0,1)),u.x),mix(G(vec3(0,1,1)),G(vec3(1,1,1)),u.x),u.y),u.z);
  #undef G
}
float gfbm(vec3 p,int n){ float s=0.,a=.5; for(int i=0;i<n;i++){ s+=a*gn(p); p=p*2.03+17.1; a*=.5; } return s; }
// 2D Voronoi: x nearest distance, y distance to the border, z cell id
vec3 voro(vec2 x){ vec2 n=floor(x),f=fract(x),mg,mr; float md=8.,id=0.;
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j),o=hash22(n+g),r=g+o-f; float d=dot(r,r); if(d<md){md=d;mr=r;mg=g;id=hash12(n+g+7.7);} }
  float d1=md; md=8.;
  for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){ vec2 g=mg+vec2(i,j),o=hash22(n+g),r=g+o-f; if(dot(mr-r,mr-r)>1e-5) md=min(md,dot(.5*(mr+r),normalize(r-mr))); }
  return vec3(sqrt(d1),md,id); }
// Ray vs sphere at origin: near and far, or -1
vec2 raySphere(vec3 o,vec3 d,float r){ float b=dot(o,d),c=dot(o,o)-r*r,h=b*b-c; if(h<0.) return vec2(-1.); h=sqrt(h); return vec2(-b-h,-b+h); }
vec2 rayBox(vec3 o,vec3 d,vec3 b){ vec3 m=1./d,n=m*o,k=abs(m)*b,a=-n-k,c=-n+k; float x=max(max(a.x,a.y),a.z),y=min(min(c.x,c.y),c.z); return x>y||y<0.?vec2(-1.):vec2(x,y); }
`;

// Physically shaped surface light: one key, a sky/ground ambient, optional wrap for translucent matter.
export const LIGHT = /* glsl */`
uniform highp sampler2D uShadow; uniform mat4 uShadowMat; uniform float uShadowOn, uShadowSoft;
#ifdef FRAG
float shadow(vec3 p,vec3 n){ // one soft shadow map, always fitted to the frame, so it is equally sharp at every scale
  if(uShadowOn<.5) return 1.;
  vec4 q=uShadowMat*vec4(p+n*.0022,1.); vec3 s=q.xyz*.5+.5; vec2 e=min(s.xy,1.-s.xy); float edge=smoothstep(0.,.06,min(e.x,e.y)); if(edge<=0.||s.z>1.) return 1.;
  float a=ign(gl_FragCoord.xy)*6.283,o=0.,blk=0.,nb=0.; vec2 cs=vec2(cos(a),sin(a));
  for(float i=0.;i<${pick(8, 4)}.;i++){ float r=sqrt((i+.5)/${pick(8, 4)}.),t=i*2.39996; vec2 d=vec2(cos(t),sin(t))*r; d=vec2(d.x*cs.x-d.y*cs.y,d.x*cs.y+d.y*cs.x)*uShadowSoft*.02; float z=textureLod(uShadow,s.xy+d,0.).r; if(z<s.z-.0002){blk+=z;nb++;} }
  if(nb<.5) return 1.; float pen=clamp((s.z-blk/nb)*uShadowSoft*.9,.0006,.02);
  float wd=pen*.045+.00035; for(float i=0.;i<${pick(18, 6)}.;i++){ float r=sqrt((i+.5)/${pick(18, 6)}.),t=i*2.39996; vec2 d=vec2(cos(t),sin(t))*r; d=vec2(d.x*cs.x-d.y*cs.y,d.x*cs.y+d.y*cs.x)*pen; o+=sat((textureLod(uShadow,s.xy+d,0.).r-s.z+.0002+pen*.03)/wd+1.); }
  return mix(1.,smoothstep(.0,1.,o/${pick(18, 6)}.),edge); }
#endif
float D_ggx(float nh,float a){ float a2=a*a,d=nh*nh*(a2-1.)+1.; return a2/(PI*d*d); }
float V_smith(float nv,float nl,float a){ float k=a*.5; return .25/((nv*(1.-k)+k)*(nl*(1.-k)+k)); }
struct Surf { vec3 n; vec3 v; vec3 alb; float rough; float f0; float metal; float ao; float shadow; float wrap; vec3 sss; };
Surf surf(vec3 n,vec3 v,vec3 alb,float rough){ Surf s; s.n=n; s.v=v; s.alb=alb; s.rough=rough; s.f0=.04; s.metal=0.; s.ao=1.; s.shadow=1.; s.wrap=0.; s.sss=vec3(0); return s; }
vec3 ambient(vec3 n){ return mix(uAmbDn,uAmbUp,n.y*.5+.5); }
vec3 envSpec(vec3 r,float rough){ // a soft studio: sky, ground, horizon glow and the key as an area light
  float w=mix(.02,.6,rough); vec3 c=mix(uAmbDn,uAmbUp,smoothstep(-w,w,r.y));
  c+=uAmbUp*.6*exp(-abs(r.y)*8.)*(1.-rough);
  return c; }
vec3 lit(Surf s){
  vec3 l=uKeyDir,h=normalize(l+s.v); float a=max(s.rough*s.rough,.004);
  float ndl=dot(s.n,l),nl=sat(ndl),nv=clamp(dot(s.n,s.v),1e-3,1.),nh=sat(dot(s.n,h)),vh=sat(dot(s.v,h));
  vec3 F0=mix(vec3(s.f0),s.alb,s.metal),F=F0+(1.-F0)*pow(1.-vh,5.);
  float wl=sat((ndl+s.wrap)/((1.+s.wrap)*(1.+s.wrap)));
  vec3 dif=s.alb*(1.-s.metal)*(1.-F)/PI*wl;
  dif+=s.sss*sat((ndl+.6)/1.6)*(1.-nl)*.35;                              // light bleeding past the terminator
  vec3 spec=F*D_ggx(nh,a)*V_smith(nv,nl,a)*nl;
  vec3 Fe=F0+(max(vec3(1.-s.rough),F0)-F0)*pow(1.-nv,5.);
  vec3 amb=ambient(s.n)*s.alb*(1.-s.metal)*s.ao + envSpec(reflect(-s.v,s.n),s.rough)*Fe*mix(s.ao,1.,.2);
  return (dif*PI+spec)*uKeyCol*s.shadow+amb; }
`;

export const VERT_SCREEN = /* glsl */`
varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;

// Mesh vertex shader: vP is position relative to the look-at point (frame units), vN the world normal, vL local position.
export const VERT_MESH = /* glsl */`
varying vec3 vP,vN,vL; varying vec2 vUv;
void main(){ vL=position; vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`;
