// 背着人的行者: 只用来投影子, 所以只要剪影准确
import * as THREE from './lib/three.module.min.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
export class Figure {
  constructor(mat) {
    this.group = new THREE.Group(); this.b = {}; const cyl = new THREE.CylinderGeometry(1, 1, 1, 14, 1), sph = new THREE.SphereGeometry(1, 16, 12); this.mk = (n, taper) => { let g = cyl; if (taper) g = new THREE.CylinderGeometry(taper, 1, 1, 14, 1); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; this.group.add(m); return this.b[n] = m; }; this.ms = n => { const m = new THREE.Mesh(sph, mat); m.frustumCulled = false; this.group.add(m); return this.b[n] = m; };
    for (const n of ['thL', 'thR', 'shL', 'shR', 'uaL', 'uaR', 'faL', 'faR', 'neck', 'pL', 'pR', 'cthL', 'cthR', 'cshL', 'cshR', 'cuL', 'cuR', 'cfL', 'cfR']) this.mk(n, n[0] === 'p' ? .7 : .78);
    for (const n of ['hip', 'chest', 'head', 'hood', 'knL', 'knR', 'ftL', 'ftR', 'shoL', 'shoR', 'hdL', 'hdR', 'cb', 'cb2', 'chead', 'ckL', 'ckR', 'cfoL', 'cfoR', 'chL', 'chR']) this.ms(n);
  }
  bone(n, a, b, r) { const m = this.b[n], d = b.clone().sub(a), l = d.length(); m.position.copy(a).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(UP, d.normalize()); m.scale.set(r, l, r); }
  ball(n, p, x, y, z, q) { const m = this.b[n]; m.position.copy(p); m.scale.set(x, y ?? x, z ?? x); if (q) m.quaternion.copy(q); }
  ik(a, c, l1, l2, dir) { const d = c.clone().sub(a), L = Math.min(d.length(), l1 + l2 - .005); d.normalize(); const x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), n = dir.clone().addScaledVector(d, -dir.dot(d)).normalize(); return a.clone().addScaledVector(d, x).addScaledVector(n, h); }
  pose(o, F, R, { ph, v, lean, st, H, T }) {
    const w = Math.min(1, v * 2.2), P = (f, r, u) => o.clone().addScaledVector(F, f).addScaledVector(R, r).add(V(0, u, 0)), br = Math.sin(T * 2.3) * .008;
    const roll = lean * .30 + Math.sin(ph) * .05 * w, fw = .36 + .10 * w + st * .5, drop = st * .42;
    const foot = s => { const p = ph + (s > 0 ? 0 : Math.PI), c = ((p / Math.PI) % 2 + 2) % 2; let x, y = 0; if (c < 1.1) x = mix(.27, -.27, c / 1.1); else { const q = (c - 1.1) / .9; x = mix(-.27, .27, q * q * (3 - 2 * q)); y = Math.sin(Math.PI * q) * .19; } x *= w; return P(x, s * .13 - lean * .05, H(x) + .06 + y * w); };
    const hip = P(-.05, lean * .08, .84 - drop + Math.abs(Math.cos(ph)) * .025 * w), up = V().addScaledVector(F, Math.sin(fw)).addScaledVector(UP, Math.cos(fw)).addScaledVector(R, Math.sin(roll)).normalize(), side = R.clone().addScaledVector(up, -R.dot(up)).normalize(), back = side.clone().cross(up).normalize(); if (back.dot(F) > 0) back.negate();
    const J = (u, s, bk = 0) => hip.clone().addScaledVector(up, u).addScaledVector(side, s).addScaledVector(back, bk); const q = new THREE.Quaternion().setFromUnitVectors(UP, up);
    this.ball('hip', J(.03, 0), .165, .15, .13, q); this.ball('chest', J(.36 + br, 0), .185, .27, .14, q); this.bone('neck', J(.52, 0), J(.66, 0, -.03), .06); this.ball('head', J(.72, -.055, -.06), .098, .125, .11, q); this.ball('hood', J(.73, -.055, -.03), .112, .125, .115, q);
    for (const [k, s] of [['L', -1], ['R', 1]]) { const f = foot(s), h = J(0, s * .095), kn = this.ik(h, f, .43, .43, F); this.bone('th' + k, kn, h, .098); this.ball('kn' + k, kn, .068); this.bone('sh' + k, f, kn, .066); this.ball('ft' + k, f.clone().addScaledVector(F, .06).add(V(0, -.015, 0)), .062, .058, .062);
      const sh = J(.49, s * .20), c2 = ((ph + (s > 0 ? Math.PI : 0)) / Math.PI % 2 + 2) % 2, sw = Math.sin(c2 * Math.PI) * .20 * w, hd = P(.40 + sw, s * .43 + lean * .06, .98 - drop * .7 + Math.max(0, sw) * .25), el = this.ik(sh, hd, .30, .28, R.clone().multiplyScalar(s).add(V(0, -.9, 0))); this.ball('sho' + k, sh, .085); this.bone('ua' + k, el, sh, .062); this.bone('fa' + k, hd, el, .05); this.ball('hd' + k, hd, .055); const tip = P(.52 + sw * 1.4, s * .50, H(.5 + sw) + (sw > .1 ? .05 : 0)); this.bone('p' + k, tip, hd.clone().addScaledVector(hd.clone().sub(tip).normalize(), .10), .011);
      // 背上的人: 腿从你腰侧垂下来, 手臂搭在你肩上
      const dg = Math.sin(ph * 1 + s) * .05 * w + Math.sin(T * 1.7 + s) * .012, ch = J(.13, s * .15, .20), ck = J(.02, s * .285, -.10), cf = ck.clone().add(V(0, -.40, 0)).addScaledVector(R, s * .035 + dg).addScaledVector(F, .05 + dg); this.bone('cth' + k, ck, ch, .085); this.ball('ck' + k, ck, .066); this.bone('csh' + k, cf, ck, .058); this.ball('cfo' + k, cf.clone().add(V(0, -.03, 0)).addScaledVector(F, .05), .055, .055, .055);
      const cs = J(.62, s * .165, .17), ce = J(.50, s * .21, -.10), cw = J(.27, s * .10 + dg * .4, -.21); this.bone('cu' + k, ce, cs, .056); this.bone('cf' + k, cw, ce, .047); this.ball('ch' + k, cw, .05); }
    this.ball('cb', J(.42, .01, .21), .185, .30, .13, q); this.ball('cb2', J(.18, 0, .23), .165, .17, .14, q); this.ball('chead', J(.83 + Math.sin(ph) * .008 * w, .125, .07), .105, .128, .115, q);
  }
}
const mix = (a, b, t) => a + (b - a) * t;
