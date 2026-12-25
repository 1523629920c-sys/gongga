// 高原大气: 透射率 / 多次散射 / 天空视图 / 环境辐照度 查找表 (Hillaire 2020 的做法, 含臭氧, 所以有真实的地影和维纳斯带)
import * as THREE from './lib/three.module.min.js';

export const COMMON = /* glsl */`
precision highp float; precision highp sampler2D; precision highp sampler3D;
#define PI 3.14159265
const float Rg=6360., Rt=6460.;
const vec3 bR=vec3(5.802,13.558,33.1)*1e-3;
const vec3 bO=vec3(.650,1.881,.085)*1e-3;
uniform float uMie;
void medium(float h, out vec3 sR, out float sM, out vec3 ex){
  float r=exp(-h/8.), m=exp(-h/1.2)*uMie+exp(-h/2.8)*.10*uMie, o=max(0.,1.-abs(h-25.)/15.);
  sR=bR*r; sM=3.996e-3*m; ex=sR+4.44e-3*m+bO*o; }
float phR(float c){ return 3./(16.*PI)*(1.+c*c); }
float phM(float c){ const float g=.76; float g2=g*g; return 3./(8.*PI)*(1.-g2)*(1.+c*c)/((2.+g2)*pow(1.+g2-2.*g*c,1.5)); }
vec2 trUV(float h,float mu){ float r=Rg+clamp(h,.001,99.9), H=sqrt(Rt*Rt-Rg*Rg), rho=sqrt(max(0.,r*r-Rg*Rg));
  float d=max(0.,-r*mu+sqrt(max(0.,r*r*(mu*mu-1.)+Rt*Rt))), a=Rt-r, b=rho+H; return vec2((d-a)/(b-a),rho/H); }
vec2 msUV(float h,float c){ return vec2(sqrt(clamp((c+.3)/1.3,0.,1.)),sqrt(clamp(h/100.,0.,1.)))*(31./32.)+.5/32.; }
`;
export const SUNLIB = /* glsl */`
uniform sampler2D uTr,uMs,uSky,uIrr; uniform vec3 uSunDir;
vec3 sunT(float h,float mu){ float r=Rg+h, mh=-sqrt(max(0.,1.-(Rg*Rg)/(r*r))); return textureLod(uTr,trUV(h,mu),0.).rgb*smoothstep(-.0065,.0065,mu-mh); }
const float DIP=.0378; // 4574 m 处的地平线下沉
vec2 skyUV(vec3 d,vec3 s){ float l=asin(clamp(d.y,-1.,1.))+DIP; float v=.5+.5*sign(l)*sqrt(abs(l)/(PI*.5));
  float u=acos(clamp(dot(normalize(d.xz+1e-6),normalize(s.xz+1e-6)),-1.,1.))/PI; return vec2(u*(191./192.)+.5/192.,clamp(v,.004,.996)); }
vec3 skyL(vec3 d){ return textureLod(uSky,skyUV(d,uSunDir),0.).rgb; }
vec3 irr(vec3 n){ vec2 a=normalize(n.xz+1e-5), b=normalize(uSunDir.xz+1e-5); return textureLod(uIrr,vec2(acos(clamp(dot(a,b),-1.,1.))/PI*(15./16.)+.5/16.,n.y*.5*(15./16.)+.5),0.).rgb; }
`;
const V = `out vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }`;

export class Pass {
  constructor(renderer){ this.r=renderer; const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(new Float32Array([-1,-1,0,3,-1,0,-1,3,0]),3));
    this.mesh=new THREE.Mesh(g); this.mesh.frustumCulled=false; this.scene=new THREE.Scene(); this.scene.add(this.mesh); this.cam=new THREE.Camera(); }
  mat(frag,uniforms,extra={}){ return new THREE.RawShaderMaterial({glslVersion:THREE.GLSL3,vertexShader:'precision highp float; in vec3 position;'+V,fragmentShader:frag,uniforms,depthTest:false,depthWrite:false,...extra}); }
  run(mat,target,clear=false){ this.mesh.material=mat; this.r.setRenderTarget(target); if(clear)this.r.clear(); this.r.render(this.scene,this.cam); }
}
export const rt=(w,h,o={})=>new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,depthBuffer:false,generateMipmaps:false,...o});

export class Atmosphere {
  constructor(pass){
    this.p=pass; this.sunDir=new THREE.Vector3(0,1,0); this.last=9;
    this.tr=rt(256,64); this.ms=rt(32,32); this.sky=rt(192,128); this.irr=rt(16,16);
    const u=this.uniforms={uTr:{value:this.tr.texture},uMs:{value:this.ms.texture},uSky:{value:this.sky.texture},uIrr:{value:this.irr.texture},uSunDir:{value:this.sunDir},uMie:{value:.9}};
    const O='in vec2 vUv; out vec4 o;';
    pass.run(pass.mat(COMMON+O+`void main(){ float H=sqrt(Rt*Rt-Rg*Rg), rho=H*vUv.y, r=sqrt(rho*rho+Rg*Rg), a=Rt-r, b=rho+H, d=a+vUv.x*(b-a); float mu=d<=0.?1.:clamp((H*H-rho*rho-d*d)/(2.*r*d),-1.,1.);
      vec3 t=vec3(0); const int N=48; float px=0.; for(int i=0;i<N;i++){ float x=(float(i)+.5)/float(N); x=d*x; float h=sqrt(r*r+x*x+2.*r*mu*x)-Rg; vec3 sR,ex; float sM; medium(max(h,0.),sR,sM,ex); t+=ex*d/float(N);} o=vec4(exp(-t),1.); }`,{uMie:u.uMie}),this.tr);
    // 多次散射
    pass.run(pass.mat(COMMON+SUNLIB.replace('uSky,uIrr','uSky,uIrr')+O+`void main(){ vec2 q=(vUv-.5/32.)*(32./31.); float c=q.x*q.x*1.3-.3, h=max(q.y*q.y*100.,.01), r=Rg+h; vec3 L2=vec3(0),F=vec3(0); const int A=8,N=20;
      for(int i=0;i<A;i++)for(int j=0;j<A;j++){ float th=PI*2.*(float(i)+.5)/float(A), z=1.-2.*(float(j)+.5)/float(A), s=sqrt(1.-z*z); vec3 d=vec3(s*cos(th),z,s*sin(th));
        float disc=r*r*(z*z-1.)+Rg*Rg; bool g=z<0.&&disc>0.; float t=g?-r*z-sqrt(disc):-r*z+sqrt(r*r*(z*z-1.)+Rt*Rt); vec3 T=vec3(1); float dt=t/float(N); vec3 sd=vec3(sqrt(max(0.,1.-c*c)),c,0.);
        for(int k=0;k<N;k++){ float x=(float(k)+.3)*dt; vec3 p=vec3(0,r,0)+d*x; float rr=length(p), hh=max(rr-Rg,0.); vec3 sR,ex; float sM; medium(hh,sR,sM,ex); vec3 st=exp(-ex*dt), sc=sR+sM, I=(1.-st)/max(ex,1e-7); vec3 sT=sunT(hh,dot(p/rr,sd));
          L2+=T*I*sc*sT/(4.*PI); F+=T*I*sc; T*=st; }
        if(g){ vec3 p=vec3(0,r,0)+d*t; vec3 n=normalize(p); L2+=T*.35/PI*max(dot(n,sd),0.)*sunT(.01,dot(n,sd)); } }
      L2/=64.; F/=64.; o=vec4(L2/(1.-F),1.); }`,u),this.ms);
    this.skyMat=pass.mat(COMMON+SUNLIB+O+`uniform float uAlt; void main(){ float u=(vUv.x-.5/192.)*(192./191.)*PI, v=(vUv.y-.5)*2., l=sign(v)*v*v*PI*.5-DIP; vec3 d=vec3(cos(l)*cos(u),sin(l),cos(l)*sin(u)), sd=vec3(length(uSunDir.xz),uSunDir.y,0.);
      float r=Rg+uAlt, z=d.y, disc=r*r*(z*z-1.)+Rg*Rg; bool g=z<0.&&disc>0.; float t=g?-r*z-sqrt(disc):-r*z+sqrt(r*r*(z*z-1.)+Rt*Rt); float c=dot(d,sd); vec3 L=vec3(0),T=vec3(1); const int N=40; float x0=0.;
      for(int k=0;k<N;k++){ float f=(float(k)+1.)/float(N), x1=t*f*f, dt=x1-x0, x=x0+dt*.4; x0=x1; vec3 p=vec3(0,r,0)+d*x; float rr=length(p), h=max(rr-Rg,0.), mu=dot(p/rr,sd); vec3 sR,ex; float sM; medium(h,sR,sM,ex);
        vec3 st=exp(-ex*dt), S=sunT(h,mu)*(sR*phR(c)+sM*phM(c))+(sR+sM)*textureLod(uMs,msUV(h,mu),0.).rgb; L+=T*S*(1.-st)/max(ex,1e-7); T*=st; }
      o=vec4(L,1.); }`,{...u,uAlt:{value:4.57}});
    this.irrMat=pass.mat(COMMON+SUNLIB+O+`void main(){ float a=(vUv.x-.5/16.)*(16./15.)*PI, y=clamp((vUv.y-.5)*2.*(16./15.),-1.,1.), s=sqrt(1.-y*y); vec3 sx=normalize(vec3(uSunDir.x,0.,uSunDir.z)+1e-6), sz=vec3(-sx.z,0.,sx.x), n=s*(cos(a)*sx+sin(a)*sz)+vec3(0,y,0);
      vec3 up=vec3(0),L=vec3(0); const int N=160; float w=0.; for(int i=0;i<N;i++){ float z=1.-(float(i)+.5)/float(N), p=float(i)*2.39996, q=sqrt(1.-z*z); up+=skyL(vec3(q*cos(p),z,q*sin(p)))*z; } up*=2.*PI/float(N);
      vec3 G=.72/PI*(up+sunT(4.5,uSunDir.y)*max(uSunDir.y+.05,0.));
      for(int i=0;i<N;i++){ float z=1.-2.*(float(i)+.5)/float(N), p=float(i)*2.39996, q=sqrt(1.-z*z); vec3 d=vec3(q*cos(p),z,q*sin(p)); float k=max(dot(d,n),0.); L+=(d.y>-.03?skyL(d):G)*k; } o=vec4(L*4.*PI/float(N),1.); }`,u);
  }
  update(){ if(Math.abs(this.sunDir.y-this.last)<2e-4) return; this.last=this.sunDir.y; this.p.run(this.skyMat,this.sky); this.p.run(this.irrMat,this.irr); }
}
