// 世界: 远山(真实高程+卫星影像) / 近景雪坡 / 岩石 / 经幡 / 吹雪 / 云
import * as THREE from './lib/three.module.min.js';
import { COMMON, SUNLIB } from './atmosphere.js';

const HEAD = COMMON + SUNLIB + /* glsl */`
uniform float uSunI,uAlt0; uniform vec3 uMoonDir; uniform float uMoonI; uniform vec3 uCam;
uniform sampler2D uShA; uniform vec4 uShR; // 云影/山影高度图
uniform float uFog; uniform vec3 uFogC;
float altOf(vec3 w){ return w.y+uAlt0+dot(w.xz,w.xz)*6.828e-8; }
float shAlt(vec2 xz){ return textureLod(uShA,(xz-uShR.xy)/uShR.z,0.).r; }
// 空气透视: 真实消光 + 单次散射 + 多次散射
vec3 aerial(vec3 col,vec3 w){ vec3 d=w-uCam; float D=length(d); vec3 v=d/D; float km=D*1e-3, h0=(uCam.y+uAlt0)*1e-3, h1=altOf(w)*1e-3; vec3 sR,ex; float sM; medium(max(mix(h0,h1,.5),.1),sR,sM,ex); vec3 T=exp(-ex*km);
  float c=dot(v,uSunDir), hm=mix(h0,h1,.6), lit=0.; for(int i=0;i<3;i++){ vec3 q=mix(uCam,w,(float(i)+.6)/3.3); lit+=smoothstep(-120.,160.,altOf(q)-shAlt(q.xz)); } lit/=3.;
  vec3 J=sunT(hm,uSunDir.y)*lit*(sR*phR(c)+sM*phM(c))+(sR+sM)*textureLod(uMs,msUV(hm,uSunDir.y),0.).rgb;
  return col*T+J*(1.-T)/max(ex,1e-6)*uSunI; }
uniform vec3 uTw; // 暮光: 太阳落下后高空仍被照亮的蓝
vec3 amb(vec3 n){ vec3 i=irr(n)*1.4; float k=smoothstep(-.035,-.105,uSunDir.y); i=mix(i,dot(i,vec3(.2126,.7152,.0722))*vec3(.62,.92,1.45),k); return i+(uTw*2.6+uMoonI/uSunI*vec3(.055,.082,.135)*smoothstep(-.02,.12,uMoonDir.y))*(.65+.35*n.y); }
vec3 fogCol(){ return uFogC*(amb(vec3(0,1,0))*.27+sunT(4.75,uSunDir.y+.006)*.085)*uSunI; }
vec3 whiteout(vec3 col,float D){ return mix(fogCol(),col,exp(-D*uFog)); }
`;
const VCOM = `precision highp float; uniform mat4 projectionMatrix,viewMatrix,modelMatrix; in vec3 position;`;

// ---------------------------------------------------------------- 远山
export function makeFar(U, data, meta) {
  // 从紧凑格式还原极坐标网格
  const B = data.far, [na, nr, nv, nq] = new Uint32Array(B, 0, 4); let o = 16; const az = new Float32Array(B, o, na); o += na * 4; const Rr = new Float32Array(B, o, nr); o += nr * 4;
  const bits = n => { const u = new Uint8Array(B, o, (n + 7) >> 3); o += (u.length + 3) & ~3; return i => (u[i >> 3] >> (i & 7)) & 1; }; const um = bits(na * nr), qm = bits((na - 1) * (nr - 1)), fm = bits((na - 1) * (nr - 1)); const hq = new Uint16Array(B, o, nv);
  const P = new Float32Array(nv * 3), id = new Int32Array(na * nr).fill(-1); let k = 0; for (let i = 0; i < na; i++) { const a = (az[i] + meta.brg) * Math.PI / 180, s = Math.sin(a), c = Math.cos(a); for (let j = 0; j < nr; j++) if (um(i * nr + j)) { id[i * nr + j] = k; P[k * 3] = s * Rr[j]; P[k * 3 + 1] = hq[k] * .12 - 4000; P[k * 3 + 2] = -c * Rr[j]; k++; } }
  const I = new Uint32Array(nq * 6); let n = 0; for (let i = 0; i < na - 1; i++) for (let j = 0; j < nr - 1; j++) { const q = i * (nr - 1) + j; if (!qm(q)) continue; const a = id[i * nr + j], b = id[(i + 1) * nr + j], c = id[i * nr + j + 1], d = id[(i + 1) * nr + j + 1]; if (fm(q)) I.set([a, c, d, a, d, b], n); else I.set([a, c, b, b, c, d], n); n += 6; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setIndex(new THREE.BufferAttribute(I, 1));
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, ...data.farU },
    side: THREE.DoubleSide, vertexShader: VCOM + `out vec3 vW; void main(){ vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: HEAD + /* glsl */`in vec3 vW; out vec4 o;
uniform sampler2D tA0,tN0,tH0,tA1,tN1,tH1,tRk,tA2,tN2; uniform vec3 uT0,uT1,uT2;
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
void main(){
  vec2 a=(vW.xz-uT0.xy)/uT0.z, b=(vW.xz-uT1.xy)/uT1.z; vec2 e=min(a,1.-a); float f=smoothstep(0.,.02,min(e.x,e.y));
  vec4 A=mix(texture(tA1,b),texture(tA0,a),f); vec3 N3=mix(texture(tN1,b).rgb,texture(tN0,a).rgb,f); float hor=mix(texture(tH1,b).r,texture(tH0,a).r,f)*60.-10.;
  { vec2 p=(vW.xz-uT2.xy)/uT2.z, q=min(p,1.-p); float k=smoothstep(0.,.04,min(q.x,q.y)); A=mix(A,texture(tA2,p),k); N3=mix(N3,texture(tN2,p).rgb,k); }
  float hk=altOf(vW); hor=max(hor,-degrees(sqrt(max(hk-4700.,0.)*2.731e-7)));
  vec3 alb=A.rgb*A.rgb; float D0=length(vW-uCam), nz=smoothstep(4200.,900.,D0); if(nz>0.){ float q=texture(tRk,vW.xz/61.).r*.9+texture(tRk,vW.zx/17.3).g*.7+texture(tRk,vW.xz/4.7).r*.5*smoothstep(900.,150.,D0)-1.05*(1.-.24*(1.-smoothstep(900.,150.,D0))); float L=dot(alb,vec3(.333)); float k=smoothstep(.28,.44,L*.75+.225+q*.8); alb=mix(alb,mix(vec3(.115,.10,.086)*(1.+q*1.1),vec3(.84,.865,.90),k),nz*.92); } vec2 nx=(N3.xy-.50196)*2.; float ao=N3.z; float D=length(vW-uCam);
  // 近一些的山坡补细节, 远处完全用卫星影像本身
  float nr=exp(-D/1500.); vec3 dn=(texture(tRk,vW.xz/83.).rgb-.5)*1.0+(texture(tRk,vW.zx/19.).rgb-.5)*.8; nx+=dn.xy*nr*.9;
  vec3 n=normalize(vec3(nx.x,sqrt(max(.02,1.-dot(nx,nx))),nx.y));
  float el=degrees(asin(uSunDir.y)); float sh=smoothstep(-.30,.30,el-hor);
  float h=altOf(vW)*1e-3; vec3 S=sunT(h,uSunDir.y+.006); float nl=max(dot(n,uSunDir),0.);
  float snow=smoothstep(.28,.55,dot(alb,vec3(.33)));
  float ndl=mix(nl,pow(nl*.92+.08,.85)*step(.001,nl),snow);
  vec3 E=S*ndl*sh; vec3 am=amb(n)*mix(.35,1.,ao);
  // 雪坡之间互相反光: 阴影里也会泛出对面被照亮的颜色
  vec3 bounce=S*.10*(1.-ao)*smoothstep(-2.,3.,el)*vec3(1.,.96,.92);
  vec3 c=alb/PI*(E+am+bounce)*uSunI; c+=alb/PI*max(dot(n,uMoonDir),0.)*uMoonI*vec3(.80,.9,1.1);
  c=aerial(c,vW); o=vec4(whiteout(c,D),1.); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
}

// ---------------------------------------------------------------- 近景通用: 影子贴图采样 (离投影物越远越虚)
const SHADOW = /* glsl */`
uniform highp sampler2D uSm; uniform mat4 uSmM; uniform vec3 uSmS; // 宽 高 深(米)
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float shadow(vec3 w,vec3 n,float px){ vec4 q=uSmM*vec4(w+n*.02,1.); vec3 p=q.xyz*.5+.5; if(any(lessThan(p.xy,vec2(.002)))||any(greaterThan(p.xy,vec2(.998)))||p.z>1.) return 1.;
  float a0=ign(gl_FragCoord.xy)*6.283, bias=.035/uSmS.z, bl=0.,ct=0.; for(int i=0;i<8;i++){ float r=sqrt((float(i)+.5)/8.)*.10, a=a0+float(i)*2.4; float z=textureLod(uSm,p.xy+vec2(cos(a),sin(a))*r/uSmS.xy,0.).r; if(z<p.z-bias){ bl+=z; ct++; } }
  if(ct<.5) return 1.; float dist=(p.z-bl/ct)*uSmS.z, R=clamp(dist*.0052,.006,.16), s=0.; for(int i=0;i<14;i++){ float r=sqrt((float(i)+.5)/14.)*R, a=a0+float(i)*2.4; s+=step(p.z-bias,textureLod(uSm,p.xy+vec2(cos(a),sin(a))*r/uSmS.xy,0.).r); } return s/14.; }
`;
// ---------------------------------------------------------------- 近景雪坡
export function makeNear(U, data, meta) {
  const { ns, nt } = meta.near, Sx = new Float32Array(data.near, 0, ns), Tx = new Float32Array(data.near, ns * 4, nt), src = new Int16Array(data.near, (ns + nt) * 4), n = ns * nt, pos = new Float32Array(n * 3), sl = new Float32Array(n * 2), b = meta.brg * Math.PI / 180, sb = Math.sin(b), cb = Math.cos(b), st = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const s = Sx[(i / nt) | 0], y = src[i * 3] / 250, t = Tx[i % nt]; pos[i * 3] = sb * s + cb * t; pos[i * 3 + 1] = y; pos[i * 3 + 2] = -cb * s + sb * t; st[i * 2] = s; st[i * 2 + 1] = t; sl[i * 2] = src[i * 3 + 1] / 8000; sl[i * 2 + 1] = src[i * 3 + 2] / 8000; }
  const ix = new Uint32Array((ns - 1) * (nt - 1) * 6); let k = 0;
  for (let i = 0; i < ns - 1; i++) for (let j = 0; j < nt - 1; j++) { const a = i * nt + j; ix[k++] = a; ix[k++] = a + 1; ix[k++] = a + nt; ix[k++] = a + 1; ix[k++] = a + nt + 1; ix[k++] = a + nt; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('sl', new THREE.BufferAttribute(sl, 2)); g.setAttribute('st', new THREE.BufferAttribute(st, 2)); g.setIndex(new THREE.BufferAttribute(ix, 1));
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...U, ...data.nearU, uF: { value: new THREE.Vector4(sb, -cb, cb, sb) } },
    vertexShader: VCOM + `in vec2 sl,st; out vec3 vW; out vec2 vSl,vSt; void main(){ vW=position; vSl=sl; vSt=st; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`,
    fragmentShader: HEAD + SHADOW + /* glsl */`in vec3 vW; in vec2 vSl,vSt; out vec4 o; uniform vec4 uF; uniform sampler2D tStrip,tSn,tSa,tSd; uniform float uT;
vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float glint(vec3 w,vec3 h,float D){ float c=.0075*exp2(floor(log2(max(D,1.)*.55))); vec3 q=w/c, id=floor(q), f=fract(q)-.5; vec3 r=h33(id); float d=length(f-(r-.5)*.5); vec3 nn=normalize(r*2.-1.+vec3(0,.6,0)); return smoothstep(.32,.05,d)*smoothstep(.985,.9995,abs(dot(nn,h)))*step(.55,r.z); }
void main(){
  float D=length(vW-uCam); vec3 V=(uCam-vW)/D; vec2 suv=vec2((vSt.y+8.)/16.,(vSt.x+52.)/64.); float in_=step(0.,suv.x)*step(suv.x,1.)*step(0.,suv.y)*step(suv.y,1.);
  vec3 S3=texture(tStrip,suv).rgb; vec2 g=vSl; float cav=1.; if(in_>.5){ g+=(S3.xy-.50196)/.55; cav=clamp(.5+S3.z,.45,1.25); }
  vec2 d1=texture(tSn,vSt.yx/2.1).xy-.5, d2=texture(tSn,mat2(.8,.6,-.6,.8)*vSt.yx/.83).xy-.5, d3=texture(tSa,vSt.yx/37.).xy-.5; float nf=exp(-D/14.);
  g+=-(d1*1.25+d2*1.15*exp(-D/6.))*nf*.75 - d3*.60*(1.-exp(-D/10.));
  vec3 n=normalize(vec3(-(g.y*uF.x+g.x*uF.z),1.,-(g.y*uF.y+g.x*uF.w)));
  float ml=dot(n,uSunDir), sh=ml>-.1?shadow(vW,n,1.):1.; float far=smoothstep(-30.,60.,altOf(vW)-shAlt(vW.xz)+90.);
  vec3 S=sunT(4.574,uSunDir.y+.006)*far;
  // 雪: 光会渗进去, 明暗交界发暖, 阴影里发蓝
  vec3 wrap=vec3(.16,.10,.07), dif=max((ml+wrap)/(1.+wrap),0.)/(1.+wrap); vec3 E=S*dif*mix(vec3(sh)*smoothstep(-.01,.055,ml),vec3(1),vec3(.012,.008,.006));
  vec3 alb=vec3(.92,.935,.95)*mix(1.,texture(tSd,vSt.yx/2.1).r*1.12,.18*nf); vec3 am=amb(n)*mix(.62,1.,clamp(cav,0.,1.)); 
  vec3 c=alb/PI*(E+am)*uSunI*mix(.86,1.,clamp(cav,0.,1.));
  vec3 hv=normalize(V+uSunDir); float nh=max(dot(n,hv),0.), sp=pow(nh,42.)*.10*max(ml,0.); c+=S*sp*sh*uSunI*.35;
  float gl=glint(vW,hv,D)*exp(-D/18.); c+=S*gl*sh*uSunI*3.2*max(ml+.15,0.);
  c+=alb/PI*max(dot(n,uMoonDir),0.)*uMoonI*vec3(.8,.9,1.1);
  // 贴地吹雪
  c=aerial(c,vW); o=vec4(whiteout(c,D),1.); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
}
// ---------------------------------------------------------------- 岩石(实拍扫描, 顶面积雪)
export function rockMat(U, maps) {
  return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, tD: { value: maps.d }, tN: { value: maps.n } , tSn:{value:maps.sn}},
    vertexShader: VCOM + `in vec3 normal; in vec2 uv; out vec3 vW,vN; out vec2 vUv; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vUv=uv; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: HEAD + SHADOW + /* glsl */`in vec3 vW,vN; in vec2 vUv; out vec4 o; uniform sampler2D tD,tN,tSn;
void main(){ vec3 n=normalize(vN), dx=dFdx(vW), dy=dFdy(vW); vec2 ux=dFdx(vUv), uy=dFdy(vUv); vec3 t=normalize(dx*uy.y-dy*ux.y+1e-9), b=cross(n,t); vec3 m=texture(tN,vUv).xyz*2.-1.; vec3 nn=normalize(t*m.x*1.2+b*m.y*1.2+n*m.z);
  float D=length(vW-uCam); vec3 a=pow(texture(tD,vUv).rgb,vec3(2.2)); a=mix(vec3(dot(a,vec3(.33))),a,.35)*vec3(.60,.62,.68); vec3 q=texture(tSn,vW.xz/.9).rgb-.5; float sn=smoothstep(.52,.74,nn.y*.55+n.y*.5+q.x*.35+.02);
  nn=normalize(mix(nn,normalize(n+vec3(q.x,1.1,q.y)*.55),sn)); a=mix(a,vec3(.9,.92,.95),sn); float ml=dot(nn,uSunDir), sh=shadow(vW,n,1.); vec3 S=sunT(4.574,uSunDir.y+.006)*smoothstep(-30.,60.,altOf(vW)-shAlt(vW.xz)+90.);
  vec3 c=a/PI*(S*max(ml,0.)*sh+amb(nn)*mix(.55,1.,smoothstep(-.6,.6,n.y)))*uSunI+a/PI*max(dot(nn,uMoonDir),0.)*uMoonI; o=vec4(whiteout(aerial(c,vW),D),1.); }` });
}
// ---------------------------------------------------------------- 经幡
export function makeFlags(U, strings, tex) {
  const g = new THREE.InstancedBufferGeometry(), P = new THREE.PlaneGeometry(1, 1, 7, 7); g.setAttribute('position', P.attributes.position); g.setAttribute('uv', P.attributes.uv); g.setIndex(P.index);
  const o = [], d = [], k = []; let c = 0;
  for (const s of strings) { const L = s.a.distanceTo(s.b), n = Math.floor(L / .34); for (let i = 0; i < n; i++) { const f = t => new THREE.Vector3().lerpVectors(s.a, s.b, t).add(new THREE.Vector3(0, -4 * s.sag * t * (1 - t), 0)); const p = f((i + .5) / n), q = f((i + 1) / n).sub(f(i / n)).normalize(); o.push(p.x, p.y, p.z); d.push(q.x, q.y, q.z); k.push(c % 5, Math.random() * 6.28, .85 + Math.random() * .3, s.w); c++; } }
  g.setAttribute('iO', new THREE.InstancedBufferAttribute(new Float32Array(o), 3)); g.setAttribute('iD', new THREE.InstancedBufferAttribute(new Float32Array(d), 3)); g.setAttribute('iK', new THREE.InstancedBufferAttribute(new Float32Array(k), 4)); g.instanceCount = c;
  const VS = VCOM + `in vec2 uv; in vec3 iO,iD; in vec4 iK; uniform float uT; uniform vec3 uWind; out vec3 vW,vN; out vec2 vUv; flat out float vK; uniform mat4 uSmM; uniform float uDepth;
vec3 P(vec2 q){ float y=1.-q.y, amp=y*(.35+.65*y); float g=.75+.35*sin(uT*.7+iO.x*.6)+.2*sin(uT*1.9+iO.z); float w=sin(q.x*3.1+y*4.2-uT*9.*iK.z+iK.y)*.10+sin(q.x*5.7-y*6.8-uT*14.3+iK.y*2.)*.05; float th=1.05*g+.22*sin(uT*3.1*iK.z+iK.y); vec3 side=normalize(uWind-iD*dot(uWind,iD)); vec3 dn=normalize(vec3(0,-1.,0)*cos(th)+side*sin(th)), nn=normalize(cross(iD,dn)); 
  return iO+iD*(q.x-.5)*.30*iK.w+dn*y*.40*iK.w+nn*w*amp*1.5*iK.w+iD*sin(uT*7.+iK.y+y*3.)*.03*amp; }
void main(){ vec3 p=P(uv), a=P(uv+vec2(.02,0.))-p, b=P(uv+vec2(0.,.02))-p; vN=normalize(cross(a,b)); vW=p; vUv=uv; vK=iK.x; gl_Position=uDepth>.5?uSmM*vec4(p,1.):projectionMatrix*viewMatrix*vec4(p,1.); }`;
  const un = { ...U, tF: { value: tex }, uDepth: { value: 0 } };
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: un, vertexShader: VS, fragmentShader: HEAD + SHADOW + /* glsl */`in vec3 vW,vN; in vec2 vUv; flat in float vK; out vec4 o; uniform sampler2D tF;
void main(){ vec3 cs[5]=vec3[5](vec3(.035,.10,.40),vec3(.80,.79,.75),vec3(.55,.030,.028),vec3(.03,.24,.075),vec3(.72,.42,.025)); vec3 a=cs[int(vK+.5)]; float ink=texture(tF,vec2(vUv.x,vUv.y)).r; a=mix(a,a*.18,ink*.8); a=mix(a,vec3(dot(a,vec3(.33))),.16);
  float fr=step(.018,vUv.y+.016*sin(vUv.x*61.+vK*9.)*sin(vUv.x*23.+vK)); if(fr<.5) discard; vec3 V=normalize(uCam-vW), n=normalize(vN); float ml=dot(n,uSunDir); if(dot(n,V)<0.){ n=-n; ml=-ml; } float sh=shadow(vW,vec3(0),1.); vec3 S=sunT(4.578,uSunDir.y+.006);
  vec3 c=a/PI*(S*(max(ml,0.)+max(-ml,0.)*.55)*mix(.25,1.,sh)+amb(n)*.9)*uSunI+a/PI*uMoonI*.4; o=vec4(whiteout(aerial(c,vW),length(vW-uCam)),1.); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; const dm = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...un, uDepth: { value: 1 } }, vertexShader: VS, fragmentShader: `precision highp float; out vec4 o; void main(){ o=vec4(1); }`, colorWrite: false }); mesh.userData.depth = dm; return mesh;
}
// ---------------------------------------------------------------- 吹雪颗粒
export function makeDrift(U, n) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const r = new Float32Array(n * 4); for (let i = 0; i < r.length; i++) r[i] = Math.random(); g.setAttribute('iR', new THREE.InstancedBufferAttribute(r, 4)); g.instanceCount = n;
  const m = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...U, uBlow: { value: 1 } },
    vertexShader: VCOM + `in vec4 iR; uniform float uT,uBlow; uniform vec3 uWind,uCam; out vec2 vP; out float vA; out vec3 vW; void main(){ vec3 B=vec3(17.,5.2,17.); float low=step(iR.w,.62); vec3 v=uWind*(low>.5?7.5:4.6)*(.7+iR.x*.6)+vec3(0.,low>.5?.1:-.35,0.); vec3 p=iR.xyz*B+v*uT; p.x+=sin(uT*1.3+iR.y*40.)*.35; p.y+=sin(uT*2.1+iR.x*50.)*.16; vec3 c=uCam+vec3(0.,-.2,0.); p=mod(p-c+B*.5,B)-B*.5; if(low>.5) p.y=-1.75+.5*iR.y*iR.y+p.y*.05+ .30*max(0.,dot(p.xz,vec2(.857,-.515))); vec3 w=c+p; float D=length(p);
  vec4 q=viewMatrix*vec4(w,1.); vec3 vv=(viewMatrix*vec4(v,0.)).xyz; float s=mix(.0022,.0062,iR.x*iR.x)*(1.+smoothstep(1.2,.3,D)*2.); vec2 dir=normalize(vv.xy+1e-5); float st=1.+min(length(vv.xy)*.22,2.2); q.xy+=dir*position.x*s*st+vec2(-dir.y,dir.x)*position.y*s; vP=position.xy; vW=w; vA=uBlow*(low>.5?.75:.6)*smoothstep(.35,.9,D)*smoothstep(8.4,4.,D); gl_Position=projectionMatrix*q; }`,
    fragmentShader: HEAD + SHADOW + `in vec2 vP; in float vA; in vec3 vW; out vec4 o; void main(){ float a=exp(-dot(vP,vP)*2.6)*vA; if(a<.01) discard; vec3 S=sunT(4.574,uSunDir.y+.006); float sh=shadow(vW,vec3(0),1.); vec3 c=(S*sh*.55+amb(vec3(0,1,0))*.42)*.9/PI*uSunI+uMoonI*.12; o=vec4(c*a,a); }` });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; return mesh;
}
// ---------------------------------------------------------------- 天空 + 云 (全屏)
export const SKYFRAG = HEAD + /* glsl */`in vec2 vUv; out vec4 o; uniform mat4 uIVP; uniform float uNight,uAspect; uniform sampler2D tMoon;
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
void main(){ vec4 q=uIVP*vec4(vUv*2.-1.,1.,1.); vec3 d=normalize(q.xyz/q.w-uCam); vec3 c=skyL(d); { float k=smoothstep(-.05,-.11,uSunDir.y); c=mix(c,dot(c,vec3(.3,.5,.2))*vec3(.55,.8,1.35),k*.75); c+=uTw*mix(vec3(1.25,1.05,.95),vec3(.8,.9,1.),smoothstep(0.,.5,d.y))*(.75+.6*exp(-max(d.y,0.)*3.5)); } c*=uSunI;
  float mu=dot(d,uSunDir); c+=sunT(4.574,d.y)*smoothstep(.999986,.999991,mu)*uSunI*2e3;
  // 月亮(真实角直径 0.52°, 真实方位)
  float md=dot(d,uMoonDir); float r=acos(clamp(md,-1.,1.))/.00456; vec3 Tm=sunT(4.574,uMoonDir.y+.004); if(r<1.){ vec3 rt=normalize(cross(vec3(0,1,0),uMoonDir)), up=cross(uMoonDir,rt); vec2 p=vec2(dot(d,rt),dot(d,up))/.00456; float m=.80; m-=.30*smoothstep(.42,.1,length(p-vec2(-.25,.35)))+.26*smoothstep(.34,.08,length(p-vec2(.22,.32)))+.22*smoothstep(.3,.05,length(p-vec2(.42,.02)))+.24*smoothstep(.46,.1,length(p-vec2(-.5,-.05)))+.12*smoothstep(.25,.05,length(p-vec2(-.15,-.45))); m+=.25*smoothstep(.09,.02,length(p-vec2(-.08,-.72))); c+=mix(Tm,vec3(dot(Tm,vec3(.33))),.35)*m*uMoonI*26.*smoothstep(1.,.95,r); }
  c+=mix(Tm,vec3(.75,.88,1.1)*dot(Tm,vec3(.33)),.6)*uMoonI*(.20*exp(-r*.17)+.040*exp(-r*.030)+.010*exp(-r*.009));
  c+=vec3(.26,.52,1.28)*uMoonI*.022*smoothstep(-.02,.1,uMoonDir.y)+vec3(.4,.6,1.)*uNight*.00022;
  // 星
  vec3 s=d*230., id=floor(s); float h=h31(id); if(h>.9965){ vec3 f=fract(s)-.5; float b=smoothstep(.42,.0,length(f)); float mag=pow(fract(h*7919.),6.); c+=b*b*(.02+mag*.5)*uNight*mix(vec3(1.,.82,.66),vec3(.7,.83,1.),fract(h*3571.))*smoothstep(-.02,.22,d.y)*.35; }
  o=vec4(mix(fogCol(),c,exp(-uFog*900.)),1.); }`;

export const CLOUDFRAG = HEAD + /* glsl */`in vec2 vUv; out vec4 o; uniform mat4 uIVP,uPVP; uniform sampler2D tDepth,tHist; uniform sampler3D tNoise; uniform float uT,uSea,uVeil,uFrame,uKeep; uniform vec2 uRes;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
const float TOP=4780., BOT=3250.;
float sea(vec3 w,float a,bool det){ vec3 q=vec3(w.xz+vec2(uT*9.,uT*4.),a*1.6).xzy; float b=textureLod(tNoise,q/5200.,0.).r, b2=textureLod(tNoise,q/14500.+.37,0.).r; float b3=textureLod(tNoise,q/1900.+.21,0.).r; float top=min(TOP-215.+230.*b2+230.*(b-.5)+130.*(b3-.5),4668.-55.*b3); float d=smoothstep(top,top-95.,a)*smoothstep(BOT,BOT+140.,a); d*=smoothstep(.0,.16,b*.6+b2*.6-.20+uSea*.5); if(det&&d>.01){ float e=textureLod(tNoise,q/900.,0.).g; d=clamp(d-(1.-d)*e*.9-e*.16,0.,1.);} return d*uSea*smoothstep(900.,2100.,length(w.xz-uCam.xz)); }
float veil(vec3 w,float a,bool det){ vec3 q=vec3(w.xz+vec2(uT*26.,uT*8.),a*1.5).xzy; float b=textureLod(tNoise,q/9800.+.13,0.).r, b2=textureLod(tNoise,q/3900.+.61,0.).r; float pr=smoothstep(4650.,5100.,a)*smoothstep(7500.,6300.,a); float cv=uVeil; float d=smoothstep(1.-cv,1.-cv+.42,b*.62+b2*.38+.02)*pr; if(det&&d>.01){ float e=textureLod(tNoise,q/1150.,0.).g; d=clamp(d-(1.-d)*e*.75,0.,1.);} return d; }
void main(){ vec2 px=vUv; float z=texture(tDepth,px).r; vec4 q=uIVP*vec4(px*2.-1.,1.,1.); vec3 d=normalize(q.xyz/q.w-uCam); float tM=26000.; if(z<1.){ vec4 e=uIVP*vec4(px*2.-1.,z*2.-1.,1.); tM=min(tM,length(e.xyz/e.w-uCam)); }
  float j=fract(ign(gl_FragCoord.xy)+uFrame*.61803); vec3 L=vec3(0); float T=1.; float ca=uCam.y+uAlt0; vec3 Su=sunT(5.,uSunDir.y+.006); float c=dot(d,uSunDir); float ph=.62/(4.*PI)*(1.+.9*c*c)+.5/(4.*PI); vec3 aU=amb(vec3(0,1,0))/PI*1.15, aD=amb(vec3(0,-1,0))/PI; float wd=0.,ws=0.;
  for(int L2=0;L2<2;L2++){ bool isV=L2==1; if(isV?uVeil<.01:uSea<.01) continue; float lo=isV?4150.:BOT, hi=isV?7500.:4672.; float t0=(lo-ca)/d.y, t1=(hi-ca)/d.y; if(t0>t1){ float s=t0; t0=t1; t1=s; } t0=max(t0,isV?1800.:120.); t1=min(t1,tM); if(isV) t1=min(t1,19500.); if(t1<=t0) continue;
    const int N=STEPS; float sp=t1-t0; sp=min(sp,isV?17000.:21000.); for(int i=0;i<N;i++){ if(T<.02) break; float x=(float(i)+j)/float(N), t=t0+sp*(isV?x:x*x*.86+x*.14), dt=sp/float(N)*(isV?1.:x*1.72+.14); if(t>t1) break; vec3 w=uCam+d*t; float a=altOf(w); float de=isV?veil(w,a,true):sea(w,a,true); if(de>.004){ float sg=de*(isV?.0021:.0135);
      vec3 ls=uSunDir*(isV?420.:210.); float od=(isV?veil(w+ls,a+ls.y,false)+veil(w+ls*2.6,a+ls.y*2.6,false)*1.6:sea(w+ls,a+ls.y,false)+sea(w+ls*2.6,a+ls.y*2.6,false)*1.6)*length(ls)*(isV?.0021:.0060);
      float lit=smoothstep(-90.,170.,a-shAlt(w.xz)); float be=exp(-od)*.75+exp(-od*.22)*.42; float hf=isV?.6:smoothstep(BOT,TOP,a); vec3 S=Su*lit*be*ph*PI*1.5+mix(aD*.55,aU,hf)*mix(.66,1.12,exp(-od*.35)); S+=uMoonI/uSunI*.055*vec3(.62,.82,1.2)*mix(.35,1.,exp(-od*.5));
      float st=exp(-sg*dt); L+=T*(1.-st)*S*uSunI; wd+=T*(1.-st)*t; ws+=T*(1.-st); T*=st; } } }
  if(ws>.001){ vec3 w=uCam+d*(wd/ws); float A=1.-T; L=aerial(L/max(A,1e-4),w)*A; }
  vec4 cur=vec4(L,T); vec4 pc=uPVP*vec4(uCam+d*9000.,1.); vec2 pu=pc.xy/pc.w*.5+.5; if(uKeep>0.&&pc.w>0.&&all(greaterThan(pu,vec2(0)))&&all(lessThan(pu,vec2(1)))) cur=mix(cur,texture(tHist,pu),uKeep); o=cur; }`;
export { HEAD, SHADOW, VCOM };
