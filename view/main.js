import * as THREE from './lib/three.module.min.js';
import { COMMON, SUNLIB, Pass, rt, Atmosphere } from './atmosphere.js';
import * as W from './world.js';
import { Figure } from './figure.js';
import { Sound } from './sound.js';

const $ = s => document.querySelector(s), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const Q = new URLSearchParams(location.search), PHONE = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
const canvas = $('#c');
const R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); R.autoClear = false; R.outputColorSpace = THREE.LinearSRGBColorSpace; R.toneMapping = THREE.NoToneMapping;
const pass = new Pass(R), atm = new Atmosphere(pass);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(56, 1, .08, 60000);

// ---------- 读数据, 显示真实进度
const TOTAL = window.__total || 13.4e6, MIR = window.__mirrors || ['data/'], bar = $('#bar i'), prog = {}; let nth = 0;
const show = () => { const g = Object.values(prog).reduce((a, b) => a + b, 0); bar.style.width = clamp(g / TOTAL) * 100 + '%'; $('#load p').textContent = `正在搬运一座山… ${(Math.min(g, TOTAL) / 1e6).toFixed(1)} / ${(TOTAL / 1e6).toFixed(1)} MB`; };
async function pull(base, u, signal) { const r = await fetch(base + u, { signal }); if (!r.ok) throw new Error(u + ' ' + r.status); const rd = r.body.getReader(), c = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; c.push(value); n += value.length; prog[u] = Math.max(prog[u] || 0, n); show(); } const o = new Uint8Array(n); let k = 0; for (const x of c) { o.set(x, k); k += x.length; } return o.buffer; }
// 多线路抢跑: 先走一条, 几秒没下完就再开一条, 谁先到用谁; 失败自动换线
function buf(u) { const at = nth++, order = MIR.map((_, i) => MIR[(i + (at % 3 === 2 ? 1 : 0)) % MIR.length]), cs = []; let done = false, k = 0, bad = 0; return new Promise((ok, no) => { const go = () => { if (done || k >= order.length * 3) return; const c = new AbortController(); cs.push(c); pull(order[k++ % order.length], u, c.signal).then(d => { if (done) return; done = true; cs.forEach(x => x !== c && x.abort()); ok(d); }, e => { if (done) return; if (++bad >= order.length * 3) no(e); else setTimeout(go, 500); }); }; go(); if (order.length > 1) for (const t of [3500, 8000, 15000]) setTimeout(go, t); }); }
const json = async u => JSON.parse(new TextDecoder().decode(await buf(u)));
// 二进制数据以 base64 放在 json 里, 公开链接也能读取
async function bin(u) { const s = atob(JSON.parse(new TextDecoder().decode(await buf(u + '.json')))), o = new Uint8Array(s.length); for (let i = 0; i < o.length; i++) o[i] = s.charCodeAt(i); return o.buffer; }
async function atlas() { const n = 96, o = new Uint8Array(n * n * n * 2); await Promise.all(['noise_a.jpg', 'noise_b.jpg'].map(async (u, c) => { const im = await createImageBitmap(new Blob([await buf(u)]), { colorSpaceConversion: 'none' }), cv = document.createElement('canvas'); cv.width = 1152; cv.height = 768; const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, 1152, 768).data; for (let z = 0; z < n; z++) { const X = z % 12 * n, Y = (z / 12 | 0) * n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) o[(((z * n + j) * n) + i) * 2 + c] = d[((Y + j) * 1152 + X + i) * 4]; } })); return o; }
async function tex(u, o = {}) { const b = await buf(u), im = await createImageBitmap(new Blob([b]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); const t = new THREE.Texture(im); t.flipY = false; t.generateMipmaps = o.mip !== false; t.minFilter = o.mip === false ? (o.near ? THREE.NearestFilter : THREE.LinearFilter) : THREE.LinearMipmapLinearFilter; t.magFilter = o.near ? THREE.NearestFilter : THREE.LinearFilter; t.wrapS = t.wrapT = o.rep ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping; t.anisotropy = o.an || 4; t.needsUpdate = true; return t; }

const metaP = json('meta.json');
const [meta, farB, near, noise, A0, N0, H0, A1, N1, H1, A2, N2, HT, strip, sn, sa, sd, rk, flagT, rocks] = await Promise.all([
  metaP, bin('far'), bin('near'), atlas(), tex('focus_alb.jpg', { an: 8 }), tex('focus_nrm.jpg', { an: 8 }), tex('focus_hor.jpg'), tex('wide_alb.jpg'), tex('wide_nrm.jpg'), tex('wide_hor.jpg'), tex('peak_alb.jpg', { an: 8 }), tex('peak_nrm.jpg', { an: 8 }),
  tex('height.png', { mip: false, near: true }), tex('strip.jpg', { an: 8 }), tex('snow_nrm.jpg', { rep: true, an: 8 }), tex('snowfield_nrm.jpg', { rep: true, an: 8 }), tex('snow_disp.jpg', { rep: true }), tex('rock_nrm.jpg', { rep: true }), tex('flag.jpg', { an: 4 }), (async () => { const j = await json('rocks.json'); return Promise.all(j.map(async q => ({ ...q, bin: await bin(q.name), d: await tex(q.name + '_d.jpg', { rep: true }), n: await tex(q.name + '_n.jpg', { rep: true }) }))); })()]);
const N3 = new THREE.Data3DTexture(new Uint8Array(noise), 96, 96, 96); N3.format = THREE.RGFormat; N3.type = THREE.UnsignedByteType; N3.minFilter = N3.magFilter = THREE.LinearFilter; N3.wrapS = N3.wrapT = N3.wrapR = THREE.RepeatWrapping; N3.unpackAlignment = 1; N3.needsUpdate = true;

// ---------- 全局 uniform
const b = meta.brg * Math.PI / 180, F = new THREE.Vector3(Math.sin(b), 0, -Math.cos(b)), Rt = new THREE.Vector3(Math.cos(b), 0, Math.sin(b));
const SR = 2048, shRT = new THREE.WebGLRenderTarget(SR, SR, { depthTexture: new THREE.DepthTexture(SR, SR, THREE.UnsignedIntType), minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); shRT.depthTexture.minFilter = shRT.depthTexture.magFilter = THREE.NearestFilter;
const shAlt = rt(256, 256), hgt = rt(256, 256);
const U = { ...atm.uniforms, uSunI: { value: 20 }, uAlt0: { value: meta.alt0 }, uCam: { value: cam.position }, uMoonDir: { value: new THREE.Vector3(0, -1, 0) }, uMoonI: { value: 0 }, uShA: { value: shAlt.texture }, uShR: { value: new THREE.Vector4(meta.height.x, meta.height.z, meta.height.size, 0) }, uFog: { value: .05 }, uFogC: { value: new THREE.Vector3(1, 1, 1) }, uSm: { value: shRT.depthTexture }, uSmM: { value: new THREE.Matrix4() }, uSmS: { value: new THREE.Vector3(17, 14, 140) }, uTw: { value: new THREE.Vector3() }, uT: { value: 0 }, uWind: { value: new THREE.Vector3(.93, .05, .36).normalize() } };
const T3 = k => new THREE.Vector3(meta.tiles[k].x, meta.tiles[k].z, meta.tiles[k].size);
const far = W.makeFar(U, { far: farB, farU: { tA0: { value: A0 }, tN0: { value: N0 }, tH0: { value: H0 }, tA1: { value: A1 }, tN1: { value: N1 }, tH1: { value: H1 }, tRk: { value: rk }, tA2: { value: A2 }, tN2: { value: N2 }, uT2: { value: T3('peak') }, uT0: { value: T3('focus') }, uT1: { value: T3('wide') } } }, meta);
const snow = W.makeNear(U, { near, nearU: { tStrip: { value: strip }, tSn: { value: sn }, tSa: { value: sa }, tSd: { value: sd } } }, meta);
scene.add(far, snow);
const H = s => { const p = meta.path, x = clamp((s - p.s0) / p.ds, 0, p.h.length - 1.001), i = x | 0; return mix(p.h[i], p.h[i + 1], x - i); };
const at = (s, t, y = 0) => new THREE.Vector3().addScaledVector(F, s).addScaledVector(Rt, t).add(new THREE.Vector3(0, y, 0));
const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
const casters = new THREE.Scene(); casters.overrideMaterial = null; const cg = new THREE.BufferGeometry(); cg.setAttribute('position', snow.geometry.attributes.position); cg.setIndex(snow.geometry.index); const snowC = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 })); snowC.frustumCulled = false; casters.add(snowC);
// 岩石
const RK = [[0, 5.2, -2.9, 1.5, .4, -.35], [1, 4.4, -1.95, 1.0, 2.1, -.22], [0, 6.6, -3.6, 1.9, 3.3, -.5], [1, 1.2, 2.9, 1.25, 1.2, -.42], [0, 3.6, 4.4, 1.7, 5.1, -.6], [1, -7.5, -3.4, 1.35, .3, -.5], [0, -15.5, 3.5, 1.6, 2.6, -.75], [1, -21, -2.6, .9, 4.0, -.3], [0, -28, 4.6, 1.8, 1.9, -.8], [1, 2.1, -4.6, 1.1, 5.5, -.3]];
rocks.forEach((q, i) => { const a = new Float32Array(q.bin, 0, q.nv * 8), ib = new THREE.InterleavedBuffer(a, 8), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 3)); g.setAttribute('uv', new THREE.InterleavedBufferAttribute(ib, 2, 6)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(q.bin, q.nv * 32, q.ni), 1)); const m = W.rockMat(U, { d: q.d, n: q.n, sn });
  for (const k of RK) if (k[0] === i) for (const [S, M] of [[scene, m], [casters, depthOnly]]) { const o = new THREE.Mesh(g, M); o.position.copy(at(k[1], k[2], ground(k[1], k[2]) + k[5] * .55)); o.scale.setScalar(k[3] * .62 / q.r); o.rotation.set(k[4] * .3, k[4], k[4] * .17); S.add(o); } });
function ground(s, t) { // 近景网格上取高度
  const { ns, nt } = meta.near, a = ground.a || (ground.a = new Int16Array(near, (ns + nt) * 4)); let i = 0, j = 0; if (!ground.s) { ground.s = new Float32Array(near, 0, ns); ground.t = new Float32Array(near, ns * 4, nt); } while (i < ns - 2 && ground.s[i + 1] < s) i++; while (j < nt - 2 && ground.t[j + 1] < t) j++; return a[(i * nt + j) * 3] / 250; }
// 经幡
// 一根主杆, 四面拉开, 另一头压在雪里
const p1 = at(6.4, -3.0, ground(6.4, -3.0) + 7.6), dn = y => new THREE.Vector3(0, -y, 0), gp = (s, t) => at(s, t, ground(s, t) + .3);
const ST = [[p1.clone(), gp(6.5, 14.5), .7], [p1.clone().add(dn(.45)), gp(11.5, 12.2), .8], [p1.clone().add(dn(.2)), gp(-1.6, -7.2), .5], [p1.clone().add(dn(.3)), gp(14, -10), .6]].map(([a, b, sag]) => ({ a, b, sag, w: .95 }));
const flags = W.makeFlags(U, ST, flagT); scene.add(flags);
const flagC = new THREE.Mesh(flags.geometry, flags.userData.depth); flagC.frustumCulled = false; casters.add(flagC);
{ const pm = W.rockMat(U, { d: rocks[0].d, n: rocks[0].n, sn }), g = new THREE.CylinderGeometry(.03, .055, 8.6, 12), o = new THREE.Mesh(g, pm); o.position.copy(p1).y -= 4.2; o.rotation.z = .012; scene.add(o); const c = new THREE.Mesh(g, depthOnly); c.position.copy(o.position); c.rotation.copy(o.rotation); casters.add(c);
  const lm = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, vertexShader: W.VCOM + 'void main(){gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: W.HEAD + 'out vec4 o; void main(){ o=vec4(amb(vec3(0,1,0))*.02*uSunI,1.);}' });
  for (const { a, b, sag } of ST) { const v = []; for (let i = 0; i <= 40; i++) { const t = i / 40; v.push(new THREE.Vector3().lerpVectors(a, b, t).add(dn(4 * sag * t * (1 - t)))); } const l = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v), 60, .006, 4), lm); l.frustumCulled = false; scene.add(l); } }
const drift = W.makeDrift(U, PHONE ? 1400 : 2600);
const fig = new Figure(depthOnly); casters.add(fig.group);

// ---------- 渲染目标
let RT, RT2, CL, BL = [], EX = [rt(1, 1), rt(1, 1)], vw, vh, frame = 0, scale = +Q.get('q') || (PHONE ? .72 : 1);
const mats = {};
function size() { const dpr = Math.min(devicePixelRatio || 1, PHONE ? 2.6 : 2) * scale; vw = Math.max(2, Math.round(innerWidth * dpr)); vh = Math.max(2, Math.round(innerHeight * dpr)); R.setPixelRatio(1); R.setSize(vw, vh, false); [RT, RT2, ...(CL || []), ...BL].forEach(x => x && x.dispose());
  RT = new THREE.WebGLRenderTarget(vw, vh, { type: THREE.HalfFloatType, samples: Q.has('ms') ? +Q.get('ms') : 4, depthTexture: new THREE.DepthTexture(vw, vh, THREE.UnsignedIntType), minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }); RT2 = rt(vw, vh); const k = PHONE ? 2.6 : 2; CL = [0, 1].map(() => rt(Math.ceil(vw / k), Math.ceil(vh / k))); BL = []; let w = vw, h = vh; for (let i = 0; i < 6; i++) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); BL.push(rt(w, h)); } cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); frame = 0; }
const IVP = { value: new THREE.Matrix4() }, PVP = { value: new THREE.Matrix4() }, VPn = new THREE.Matrix4();
mats.sky = pass.mat(W.SKYFRAG, { ...U, uIVP: IVP, uNight: { value: 0 }, uAspect: { value: 1 }, tMoon: { value: null } });
mats.cloud = pass.mat(W.CLOUDFRAG.replaceAll('STEPS', PHONE ? '26' : '40'), { ...U, uIVP: IVP, uPVP: PVP, tDepth: { value: null }, tHist: { value: null }, tNoise: { value: N3 }, uSea: { value: 1 }, uVeil: { value: 1 }, uFrame: { value: 0 }, uKeep: { value: 0 }, uRes: { value: new THREE.Vector2() } });
mats.hgt = pass.mat(`precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform sampler2D t; void main(){ vec3 c=texelFetch(t,ivec2(gl_FragCoord.xy),0).rgb*255.; o=vec4((c.r*256.+c.g)/65535.*${meta.height.span}.+${meta.height.lo}.,0,0,1); }`, { t: { value: HT } }); pass.run(mats.hgt, hgt);
mats.sha = pass.mat(`precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform sampler2D t; uniform vec3 uSunDir; uniform float uS; void main(){ vec2 d=normalize(uSunDir.xz); float tn=uSunDir.y/length(uSunDir.xz), m=0.,x=90.; for(int i=0;i<64;i++){ vec2 u=vUv+d*x/uS; if(any(lessThan(u,vec2(0)))||any(greaterThan(u,vec2(1)))) break; m=max(m,texture(t,u).r-x*tn-x*x*6.8e-8); x*=1.085; } o=vec4(m,0,0,1); }`, { t: { value: hgt.texture }, uSunDir: atm.uniforms.uSunDir, uS: { value: meta.height.size } });
const BH = 'precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform sampler2D t; uniform vec2 p;';
mats.comp = pass.mat(`precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform sampler2D tC,tM,tD; float lin(float z){ return .08*60000./(60000.-z*59999.92); } void main(){ vec2 s=vec2(textureSize(tC,0)), q=vUv*s-.5, b=floor(q), f=q-b; float d=log(lin(texture(tD,vUv).r)); vec4 a=vec4(0); float w=0.; for(int j=-1;j<3;j++)for(int i=-1;i<3;i++){ vec2 u=(b+vec2(i,j)+.5)/s, e=abs(vec2(i,j)-f); float k=exp(-dot(e,e)*1.1)*(1e-4+exp(-abs(log(lin(texture(tD,u).r))-d)*7.)); a+=texture(tC,u)*k; w+=k; } a/=w; o=vec4(texture(tM,vUv).rgb*a.a+a.rgb,1.); }`, { tC: { value: null }, tM: { value: null }, tD: { value: null } });
mats.down = pass.mat(BH + `uniform float f; vec3 g(vec2 d){ vec3 c=min(texture(t,vUv+d*p).rgb,vec3(400)); return f>.5?c/(1.+dot(c,vec3(.2,.7,.1))*.02):c; } void main(){ vec3 c=g(vec2(0))*4.+g(vec2(-1,-1))+g(vec2(1,-1))+g(vec2(-1,1))+g(vec2(1,1)); o=vec4(c/8.,1); }`, { t: { value: null }, p: { value: new THREE.Vector2() }, f: { value: 0 } });
mats.up = pass.mat(BH + `void main(){ vec3 c=vec3(0); c+=texture(t,vUv+p*vec2(-1,0)*2.).rgb+texture(t,vUv+p*vec2(1,0)*2.).rgb+texture(t,vUv+p*vec2(0,1)*2.).rgb+texture(t,vUv+p*vec2(0,-1)*2.).rgb+2.*(texture(t,vUv+p*vec2(-1,1)).rgb+texture(t,vUv+p).rgb+texture(t,vUv-p).rgb+texture(t,vUv+p*vec2(1,-1)).rgb); o=vec4(c/12.*.85,1); }`, { t: { value: null }, p: { value: new THREE.Vector2() } }, { transparent: true, blending: THREE.AdditiveBlending });
mats.exp = pass.mat(`precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform sampler2D t,h; uniform float k; void main(){ float a=0.,w=0.; for(int i=0;i<12;i++)for(int j=0;j<16;j++){ vec2 u=(vec2(i,j)+.5)/vec2(12,16); float q=exp(-dot((u-vec2(.5,.55))*vec2(1.2,1.5),(u-vec2(.5,.55))*vec2(1.2,1.5))*1.6); a+=log(dot(texture(t,u).rgb,vec3(.2126,.7152,.0722))+2e-6)*q; w+=q; } float v=exp(a/w); o=vec4(mix(texture(h,vec2(.5)).r,v,k),0,0,1); }`, { t: { value: null }, h: { value: null }, k: { value: 1 } });
mats.post = pass.mat(`precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform sampler2D tM,tB,tE; uniform float uT,uKey,uBr,uFrost,uFade,uVig,uAsp; uniform vec2 uPx;
float h(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); } float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y); } float fb(vec2 p){ return n2(p)*.5+n2(p*2.1+3.)*.27+n2(p*4.3+9.)*.15+n2(p*8.7)*.08; }
vec3 agx(vec3 c){ const mat3 A=mat3(.856627153315983,.137318972929847,.11189821299995,.0951212405381588,.761241990602591,.0767994186031903,.0482516061458583,.101439036467562,.811302368396859); const mat3 B=mat3(1.1271005818144368,-.1413297634984383,-.14132976349843826,-.11060664309660323,1.157823702216272,-.11060664309660294,-.016493938717834573,-.016493938717834257,1.2519364065950405);
 const mat3 S=mat3(.6274,.0691,.0164,.3293,.9195,.0880,.0433,.0113,.8956), I=mat3(1.6605,-.1246,-.0182,-.5876,1.1329,-.1006,-.0728,-.0083,1.1187);
 c=S*c; c=A*c; c=clamp((log2(max(c,1e-10))+12.47393)/(4.026069+12.47393),0.,1.); vec3 x=c,x2=x*x,x4=x2*x2; c=15.5*x4*x2-40.14*x4*x+31.96*x4-6.868*x2*x+.4298*x2+.1191*x-.00232;
 float l=dot(c,vec3(.2126,.7152,.0722)); c=pow(max(c,0.),vec3(1.16)); l=dot(c,vec3(.2126,.7152,.0722)); c=l+(c-l)*1.48; c=B*c; c=pow(max(c,0.),vec3(2.2)); return clamp(I*c,0.,1.); }
void main(){ vec2 e=vUv-.5; float r2=dot(e*vec2(.8,1.),e*vec2(.8,1.)); vec3 c=vec3(texture(tM,vUv+e*r2*.0035).r,texture(tM,vUv).g,texture(tM,vUv-e*r2*.0035).b); vec3 bl=texture(tB,vUv).rgb; c=mix(c,bl*.32,.075); float E=uKey/max(texture(tE,vec2(.5)).r,4e-6); c*=E;
 float br=fb(vec2(vUv.x*3.*uAsp+sin(uT*.3),vUv.y*3.-uT*.55))*smoothstep(.55,.0,vUv.y)*uBr; c=mix(c,vec3(.55,.60,.68)*(.6+.4*dot(bl*E*.3,vec3(.33))),br*.45);
 float ed=smoothstep(.30,.80,length(e*vec2(1.12,.95))+.10*fb(vUv*vec2(9.*uAsp,9.))-.05); c=mix(c,vec3(.72,.80,.9)*.5+c*.3,ed*uFrost*.6); c*=1.-uVig*smoothstep(.12,.72,r2*1.7); c*=uFade; c=agx(c); c=mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c)); float g=h(gl_FragCoord.xy+fract(uT)*61.)-.5; c+=g*.022*(1.-.6*c); o=vec4(c,1.); }`,
  { tM: { value: null }, tB: { value: null }, tE: { value: null }, uT: U.uT, uKey: { value: .2 }, uBr: { value: 0 }, uFrost: { value: 0 }, uFade: { value: 1 }, uVig: { value: .5 }, uAsp: { value: 1 }, uPx: { value: new THREE.Vector2() } });

// ---------- 真实天象表 (astronomy-engine 计算, 2026-12-25, 子梅垭口)
const EPH = meta.eph; function sky(min) { const x = clamp((min - EPH.t0) / EPH.dt, 0, EPH.sun.length - 1.001), i = x | 0, f = x - i, g = k => [mix(EPH[k][i][0], EPH[k][i + 1][0], f), mix(EPH[k][i][1], EPH[k][i + 1][1], f)]; const v = ([e, a], o) => { e *= Math.PI / 180; a = (a - meta.conv) * Math.PI / 180; return o.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); }; const s = g('sun'), m = g('moon'); v(s, atm.sunDir); v(m, U.uMoonDir.value); return { sun: s[0], moon: m[0], moonAz: m[1] }; }

// ---------- 状态
const S = { mode: 'title', s: -34, t: -.1, v: 0, lean: 0, lv: 0, e: 1, cap: 1, ph: 0, clock: 17 * 60 + 55, arr: 0, stumble: 0, winded: 0, yaw: 0, pitch: 0, zoom: 0, warm: 33.4, falls: 0, rests: 0, t0: 0 };
const inp = { on: false, x: 0, y: 0, ox: 0, oy: 0, hold: 0 };
const snd = new Sound();
addEventListener('pointerdown', e => { if (S.mode === 'title') return; if (e.target.closest('button')) return; inp.on = true; inp.ox = e.clientX; inp.oy = e.clientY; inp.x = inp.y = 0; inp.hold = 0; });
addEventListener('pointermove', e => { if (!inp.on) return; const k = Math.min(innerWidth, 420) * .22, nx = (e.clientX - inp.ox) / k, ny = -(e.clientY - inp.oy) / k; if (S.mode === 'view') { S.yaw -= (nx - inp.x) * k / innerWidth * cam.fov * .02; S.pitch += (ny - inp.y) * -k / innerHeight * cam.fov * .012; S.yaw = clamp(S.yaw, -.75, .75); S.pitch = clamp(S.pitch, -.25, .35); inp.x = nx; inp.y = ny; } else { inp.x = clamp(nx, -1, 1); inp.y = clamp(ny, -1, 1); } });
const up = () => { inp.on = false; inp.x = inp.y = 0; }; addEventListener('pointerup', up); addEventListener('pointercancel', up);
const keys = {}; addEventListener('keydown', e => { keys[e.key] = 1; }); addEventListener('keyup', e => { keys[e.key] = 0; });
const LINES = [[-33.6, '别睡。跟我说话。'], [-26, '他：……你放我下来吧。', 1], [-19.5, '你看前面，影子还是两个人。'], [-11.5, '他：……前面亮了。', 1]]; let li = 0, subT = 0; const sub = (t, him) => { const el = $('#sub'); el.textContent = t; el.className = 'show' + (him ? ' him' : ''); subT = 4.2; };

function step(dt) {
  U.uT.value += dt; const T = U.uT.value; if (subT > 0 && (subT -= dt) <= 0) $('#sub').className = '';
  if (S.mode === 'climb') {
    S.t0 += dt; let ix = inp.x, iy = inp.on ? clamp(.35 + inp.y * .9, 0, 1) : 0; if (keys.ArrowUp || keys.w) iy = .85; if (keys.ArrowLeft || keys.a) ix = -.8; if (keys.ArrowRight || keys.d) ix = .8;
    if (S.winded > 0) { S.winded -= dt; iy = 0; } if (S.stumble > 0) { S.stumble -= dt; iy = 0; }
    const tgt = iy * 1.12 * (.62 + .38 * ss(0, .35, S.e)); S.v += (tgt - S.v) * Math.min(1, dt * (tgt > S.v ? 1.6 : 1.1)); if (S.v < .01) S.v = 0;   // 背着人: 起步慢, 停不住
    const op = S.ph; S.ph += S.v * dt / .56 * Math.PI; if (Math.floor(op / Math.PI) !== Math.floor(S.ph / Math.PI)) { const side = Math.floor(S.ph / Math.PI) % 2 ? 1 : -1; S.lv += side * (.30 + .45 * S.v) + (Math.random() - .5) * .5; snd.step(S.v); }
    const g = Math.sin(T * .31) * .5 + Math.sin(T * .83 + 1) * .3; S.lv += (S.lean * 2.1 * (.35 + S.v) + g * .5 * (.3 + S.v) + ix * 3.6 - S.lv * 1.5) * dt; if (S.v < .15) S.lv -= S.lean * 5 * dt; S.lean += S.lv * dt;
    if (Math.abs(S.lean) > 1 && S.stumble <= 0) { S.stumble = 1.5; S.falls++; S.e = Math.max(0, S.e - .16); S.v = 0; S.lean *= .3; S.lv = 0; snd.fall(); }
    S.cap = Math.max(.62, S.cap - dt * .0022); const use = S.v * (.050 + .035 * Math.abs(S.lean)); S.e = clamp(S.e + (S.v > .12 ? -use : .115) * dt, 0, S.cap); if (S.e <= .01 && S.winded <= 0) { S.winded = 2.6; S.rests++; }
    S.warm = Math.max(31.8, S.warm - dt * .011); S.s = Math.min(-1.05, S.s + S.v * dt * (S.s > -6.5 ? .62 : 1)); S.t = mix(S.t, -.15 + S.lean * .18, dt * .8); S.clock = 17 * 60 + 55 + 16 * clamp((S.s + 34) / 32.9);
    while (li < LINES.length && S.s >= LINES[li][0]) { sub(LINES[li][1], LINES[li][2]); li++; } if (S.s >= -1.1) { S.mode = 'view'; S.arr = 0; S.yaw = S.pitch = 0; inp.on = false; $('#hud').classList.add('off'); }
    if (S.s > -7.5 && !S.rev) { S.rev = 1; snd.reveal(); }
  } else if (S.mode === 'view') { S.v *= Math.exp(-dt * 3); S.lean *= Math.exp(-dt * 1.5); const a = S.arr; S.arr += dt; const x = S.arr;
    S.clock = 18 * 60 + 11 + 25 * ss(9, 38, x) + 27 * ss(35, 50, x) + 97 * ss(48, 70, x); if (a < 5 && x >= 5) sub('他：……是贡嘎。', 1); if (a < 13 && x >= 13) sub('按住屏幕，可以凝望'); if (a < 74 && x >= 74) end();
    S.zoom += (((inp.on && inp.hold > .35) || keys.z ? 1 : 0) - S.zoom) * Math.min(1, dt * 1.6); if (inp.on) inp.hold += dt; if (!inp.on && x > 6) { S.yaw *= Math.exp(-dt * .25); S.pitch *= Math.exp(-dt * .25); } }
  else if (S.mode === 'title') S.clock = 17 * 60 + 55; else S.arr += dt;
}
function end() { S.mode = 'end'; $('#end').classList.add('show'); $('#stat').textContent = `你用了 ${Math.round(S.t0)} 秒，踉跄 ${S.falls} 次，歇了 ${S.rests} 次。`; }
const look = new THREE.Vector3(), light = new THREE.OrthographicCamera(-8.5, 8.5, 7, -7, 1, 141); let lastSh = 99;
const PK = Math.atan2(meta.peak[1] - 1.6, Math.hypot(meta.peak[0], meta.peak[2]));
function draw(dt) {
  const T = U.uT.value, D = S.dbg || {}, view = S.mode === 'view' || S.mode === 'end', x = S.arr; const A = sky(D.clock ?? S.clock); atm.update(); frame++;
  if (Math.abs(atm.sunDir.y - lastSh) > 6e-4) { lastSh = atm.sunDir.y; pass.run(mats.sha, shAlt); }
  // 天气
  const pr = clamp((S.s + 34) / 34), vis = D.vis ?? (S.mode === 'title' ? .0 : ss(.04, .62, pr)); U.uFog.value = D.fog ?? (view ? 6e-6 * Math.exp(-x) : mix(.07, 2.5e-5, Math.pow(vis, .22))); const gust = .75 + .4 * Math.sin(T * .43) + .25 * Math.sin(T * 1.17 + 2);
  mats.cloud.uniforms.uVeil.value = D.veil ?? (view ? mix(.24, .17, ss(1.5, 13, x)) - .10 * ss(40, 60, x) : mix(1, .24, ss(-15, -6.5, S.s))); mats.cloud.uniforms.uSea.value = D.sea ?? .96; drift.material.uniforms.uBlow.value = (view ? mix(.9, .30, ss(2, 10, x)) : mix(1.15, .8, pr)) * gust;
  { const e = A.sun, k = 1.25e-5 * Math.exp((Math.max(e, -14) + 6) * .74) * ss(-.6, -3.2, e); U.uTw.value.set(.34, .56, 1).multiplyScalar(k + 2.5e-7 * ss(-5, -9, e)); }
  U.uMoonI.value = .0016 * U.uSunI.value * ss(-1, 5, A.moon) * ss(-3, -9, A.sun); mats.sky.uniforms.uNight.value = ss(-5, -13, A.sun);
  // 镜头
  const bob = Math.sin(S.ph) * .5, st = S.stumble > 0 ? Math.sin(Math.PI * clamp(1 - S.stumble / 1.5)) : 0, br = Math.sin(T * (S.mode === 'climb' ? 2.3 : 1.3)), hy = H(S.s); const s0 = S.s - .12; cam.position.copy(at(s0, S.t + bob * .045 * (S.v > .05 ? 1 : 0) + S.lean * .13, hy + 1.60 + Math.abs(Math.cos(S.ph)) * .045 * Math.min(1, S.v * 2) - st * .75 + br * .006 - (S.winded > 0 ? .12 : 0)));
  const rise = ss(-13, -4, S.s), pit = view ? mix(PK * .50, PK * .70, ss(0, 10, x)) + S.pitch : mix(-.045, PK * .50, rise) - st * .5 - (S.winded > 0 ? .10 : 0) + bob * .006, mv = view ? .045 * ss(54, 70, x) : 0, ya = (view ? S.yaw - mv : 0) + S.lean * -.03; const ca = b - ya; look.set(Math.sin(ca) * Math.cos(pit), Math.sin(pit), -Math.cos(ca) * Math.cos(pit)).add(cam.position); cam.up.set(0, 1, 0); cam.lookAt(look); cam.rotateZ(-S.lean * .11 + Math.sin(S.ph) * .006 * Math.min(1, S.v * 3) + st * .16);
  const wide = cam.aspect > 1, fv = view ? mix(mix(58, 35, ss(1.5, 15, x)), 17, S.zoom) + 6 * ss(54, 70, x) : mix(60, 58, rise); cam.fov = D.fov ?? (wide ? fv * .72 : fv); cam.updateProjectionMatrix(); if (D.cam) D.cam(cam); cam.updateMatrixWorld();
  VPn.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); IVP.value.copy(VPn).invert();
  // 影子
  fig.pose(at(S.s, S.t, hy), F, Rt, { ph: S.ph, v: S.v, lean: S.lean, st, H: ds => H(S.s + ds) - hy, T });
  const fc = at(S.s + 8, S.t, H(S.s + 8) + 1.2), sd = atm.sunDir.clone(); if (sd.y < .012) sd.y = .012; sd.normalize(); light.position.copy(fc).addScaledVector(sd, 70); light.up.set(0, 1, 0); light.lookAt(fc); light.updateMatrixWorld(); light.updateProjectionMatrix(); U.uSmM.value.multiplyMatrices(light.projectionMatrix, light.matrixWorldInverse); { const { ns, nt } = meta.near, sx = ground.s, row = v => { let i = 0; while (i < ns - 2 && sx[i + 1] < v) i++; return i; }, k = (nt - 1) * 6, a = row(S.s - 5), c = row(S.s + 24); cg.setDrawRange(a * k, (c - a) * k); snow.geometry.setDrawRange(a * k, (ns - 1 - a) * k); }
  R.setRenderTarget(shRT); R.clear(); if (A.sun > -1.2) R.render(casters, light);
  // 主画面
  R.setRenderTarget(RT); R.clear(); pass.run(mats.sky, RT); R.setRenderTarget(RT); R.render(scene, cam);
  // 云
  const cu = mats.cloud.uniforms, dst = CL[frame & 1], hist = CL[(frame + 1) & 1]; cu.tDepth.value = RT.depthTexture; cu.tHist.value = hist.texture; cu.uFrame.value = frame % 64; cu.uKeep.value = frame > 2 ? .88 : 0; pass.run(mats.cloud, dst); PVP.value.copy(VPn);
  { const c = mats.comp.uniforms; c.tC.value = dst.texture; c.tM.value = RT.texture; c.tD.value = RT.depthTexture; } pass.run(mats.comp, RT2); R.setRenderTarget(RT2); R.render(dScene, cam);
  // 泛光 + 曝光
  let src = RT2.texture, w = vw, h = vh; mats.down.uniforms.f.value = 1; for (const B of BL) { mats.down.uniforms.t.value = src; mats.down.uniforms.p.value.set(1 / w, 1 / h); pass.run(mats.down, B); src = B.texture; w = B.width; h = B.height; mats.down.uniforms.f.value = 0; }
  const e0 = EX[frame & 1], e1 = EX[(frame + 1) & 1]; mats.exp.uniforms.t.value = BL[4].texture; mats.exp.uniforms.h.value = e1.texture; mats.exp.uniforms.k.value = frame < 4 || D.snap ? 1 : 1 - Math.exp(-dt * 1.4); pass.run(mats.exp, e0);
  for (let i = BL.length - 1; i > 0; i--) { mats.up.uniforms.t.value = BL[i].texture; mats.up.uniforms.p.value.set(1 / BL[i].width, 1 / BL[i].height); pass.run(mats.up, BL[i - 1]); }
  const p = mats.post.uniforms; p.tM.value = RT2.texture; p.tB.value = BL[0].texture; p.tE.value = e0.texture; p.uAsp.value = cam.aspect; p.uKey.value = D.key ?? (.25 * mix(1, .34, ss(-2, -8, A.sun)) * mix(1, .72, ss(-8, -14, A.sun)) * mix(1, 1.0, vis)); p.uBr.value = S.mode === 'climb' ? .5 * clamp(br) * (1.1 - S.e * .6) : .12 * clamp(br); p.uFrost.value = S.mode === 'title' ? .8 : view ? .35 * Math.exp(-x * .2) : mix(.35, .95, 1 - S.e); pass.run(mats.post, null);
}
const dScene = new THREE.Scene(); dScene.add(drift);
// ---------- 界面
const hud = { e: $('#ring .v'), cap: $('#ring .k'), clk: $('#clk'), w: $('#warm'), pad: $('#pad'), nub: $('#nub'), hint: $('#hint') };
function ui() { const C = 2 * Math.PI * 52; hud.e.style.strokeDasharray = `${S.e * C * .75} ${C}`; hud.cap.style.strokeDasharray = `${S.cap * C * .75} ${C}`; hud.e.style.stroke = S.e < .22 ? '#ff6a4d' : '#fff'; const m = S.clock | 0; hud.clk.textContent = `${m / 60 | 0}:${String(m % 60).padStart(2, '0')}`; hud.w.textContent = S.warm.toFixed(1); hud.nub.style.transform = `translate(${inp.x * 26}px,${-inp.y * 26}px)`; hud.hint.textContent = S.stumble > 0 ? '稳住' : S.winded > 0 ? '喘口气' : S.t0 < 3.5 ? '按住往上推：走' : S.t0 < 9 ? '身子歪了就往反方向推' : S.e < .25 ? '松手，歇一歇' : ''; }
$('#go').onclick = async () => { $('#title').classList.add('off'); $('#hud').classList.remove('off'); snd.start(); S.mode = 'climb'; };
$('#again').onclick = () => { $('#end').classList.remove('show'); Object.assign(S, { mode: 'climb', s: -34, t: -.1, v: 0, lean: 0, lv: 0, e: 1, cap: 1, arr: 0, warm: 33.4, falls: 0, rests: 0, t0: 0, yaw: 0, pitch: 0, zoom: 0, stumble: 0, winded: 0, rev: 0 }); li = 0; $('#hud').classList.remove('off'); snd.reset(); };
addEventListener('resize', size); $('#load p').textContent = '正在点亮夕阳…'; bar.style.width = '100%'; await new Promise(r => setTimeout(r, 60)); size(); draw(.016); draw(.016); $('#load').classList.add('off'); $('#title').classList.remove('off');
document.addEventListener('visibilitychange', () => { if (snd.c) document.hidden ? snd.c.suspend() : snd.c.resume(); });
let last = performance.now(), slow = 0, fps = 60; const G = window.__g = { S, U, mats, cam, R, step, draw, size, meta, get fps() { return fps; }, auto: false, set scale(v) { scale = v; size(); }, get res() { return [vw, vh, scale]; } };
function loop(n) { requestAnimationFrame(loop); if (G.pause) return; const dt = Math.min(.05, (n - last) / 1000); fps = mix(fps, 1000 / Math.max(1, n - last), .05); last = n; step(dt); draw(dt); if (S.mode === 'climb') ui(); snd.tick(S, dt);
  // 掉帧就自动降分辨率, 保证流畅
  if (!Q.has('q') && !document.hidden) { slow = fps < 27 ? slow + dt : fps > 50 ? slow - dt * .2 : slow; if (slow > 2.5 && scale > .42) { scale *= .85; slow = 0; size(); } slow = Math.max(slow, -2); } }
requestAnimationFrame(loop);
