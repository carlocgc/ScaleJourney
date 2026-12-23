// Single-scattering atmosphere that holds from ankle height to deep space. Distances in km.
// The camera is described by its height and local "up", so nothing ever subtracts two Earth radii.
export const ATMO = /* glsl */`
#define RE 6371.0
#define HT 100.0
uniform vec3 uSun; uniform vec3 uUpC; uniform float uH0; // sun direction, camera's local up, camera height in km
const vec3 BR=vec3(5.8,13.5,33.1)*1e-3; const float BM=4.2e-3; const vec3 BO=vec3(.65,1.881,.085)*1e-3;
float hAt(float t,float mu){ float r0=RE+uH0; float q=2.*r0*mu*t+t*t; return uH0+q/(sqrt(max(r0*r0+q,1.))+r0); }
// Distance to the ground (or -1), stable at any height
float hitR(float mu,float dh){ float r0=RE+uH0,c=(uH0-dh)*(2.*RE+uH0+dh),b=r0*mu,d=b*b-c; if(d<0.) return -1.; float s=sqrt(d); return c>0.?(b>0.?-1.:c/(-b+s)):(-b+s); }
// Optical depth from height h toward a direction with zenith cosine c (Chapman function, Schuler's fit)
float chap(float X,float c){ float k=sqrt(1.5708*X); if(c>=0.) return k/((k-1.)*c+1.); float s=sqrt(max(1.-c*c,0.)); return clamp(2.*k*exp(min(X-X*s,60.))*sqrt(s)-k/((k-1.)*-c+1.),0.,1e5); }
vec3 sunT(float h,float c){ float hh=max(h,0.); float r=8.*exp(-hh/8.)*chap((RE+hh)/8.,c), m=1.2*exp(-hh/1.2)*chap((RE+hh)/1.2,c); return exp(-(BR*r+BM*1.1*m+BO*30.*exp(-abs(hh-25.)/16.)*chap((RE+hh)/15.,c)*.5)); }
struct Air { vec3 L; vec3 T; };
/** In-scattered light and transmittance over tmax km along rd. */
Air air(vec3 rd,float tmax,float jit,int N){
  float mu=dot(rd,uUpC),t0=0.; Air a; a.L=vec3(0); a.T=vec3(1);
  if(uH0>HT){ float e=hitR(mu,HT); if(e<0.) return a; t0=e; }
  float r0=RE+uH0,b=r0*mu,cT=(uH0-HT)*(2.*RE+uH0+HT),t1=min(-b+sqrt(max(b*b-cT,0.)),tmax); if(t1<=t0) return a;
  float ms=dot(rd,uSun),pr=.0597*(1.+ms*ms),g=.80,pm=.1194*(1.-g*g)*(1.+ms*ms)/((2.+g*g)*pow(1.+g*g-2.*g*ms,1.5));
  vec3 od=vec3(0),sr=vec3(0),sm=vec3(0); float n=float(N),prev=0.; bool inside=uH0<HT;
  for(int i=0;i<N;i++){ float u=(float(i)+1.)/n,w=inside?u*u:u,x=mix(t0,t1,w),dt=x-mix(t0,t1,prev),tm=mix(t0,t1,mix(prev,w,jit)); prev=w;
    float h=hAt(tm,mu); vec3 up=normalize(r0*uUpC+rd*tm); float cs=dot(up,uSun);
    float dr=exp(-max(h,0.)/8.),dm=exp(-max(h,0.)/1.2),dz=max(0.,1.-abs(h-25.)/15.);
    vec3 ds=(BR*dr+BM*1.1*dm+BO*dz)*dt; vec3 T=exp(-(od+ds*.5))*sunT(h,cs); od+=ds; sr+=T*dr*dt; sm+=T*dm*dt;
  }
  a.L=(sr*BR*pr+sm*BM*pm)*22.; a.L+=sr*BR*.05*3.; a.T=exp(-od); return a; }
`;
