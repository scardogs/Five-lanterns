// The five weapons: shapes, how they sit in the hands or on the back, and where their edges are.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { B } from './rig.js';
import { ARMS } from './styles.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Z = V(0, 0, 1), m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), v0 = V(), v1 = V(), v2 = V(), ONE = V(1, 1, 1);
const FIST_R = [V(Math.SQRT1_2, -Math.SQRT1_2, 0), V(-Math.SQRT1_2, -Math.SQRT1_2, 0)].map(v => v.multiplyScalar(.046)); // from wrist to the middle of the fist

// ---------- shapes. Every weapon lies along +z with its cutting edge towards -y ----------
const paint = (g, c) => { g = g.index ? g.toNonIndexed() : g; g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(typeof c === 'function' ? c(g.attributes.position.getX(i), g.attributes.position.getY(i), g.attributes.position.getZ(i)) : c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const rod = (r0, r1, z0, z1, c, seg = 12) => paint(new THREE.CylinderGeometry(r1, r0, z1 - z0, seg, 1).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2), c);
const ball = (r, z, c, sx = 1, sy = 1, sz = 1) => paint(new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz).translate(0, 0, z), c);
const ring = (r, t, z, c) => paint(new THREE.TorusGeometry(r, t, 8, 16).translate(0, 0, z), c);
/** A ground blade: sections [z, spine y, edge y, half thickness]; ridge = where it is thickest */
function blade(S, c, ridge = .5) {
  const P = [], quad = (a, b, d, e) => P.push(...a, ...b, ...d, ...a, ...d, ...e), sec = ([z, y0, y1, t]) => { const m = y0 + (y1 - y0) * ridge; return [[0, y0, z], [t, m, z], [0, y1, z], [-t, m, z]]; };
  for (let i = 0; i < S.length - 1; i++) { const a = sec(S[i]), b = sec(S[i + 1]); for (let k = 0; k < 4; k++) { const j = (k + 1) % 4; quad(a[k], a[j], b[j], b[k]); } } const a = sec(S[0]); quad(a[0], a[3], a[2], a[1]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return paint(g, c);
}
const STEEL = [.82, .85, .90], DARK = [.05, .035, .03], GOLD = [.95, .62, .20], RED = [.50, .012, .010], WOOD = (x, y, z) => { const k = .75 + .25 * Math.sin(z * 90 + Math.sin(z * 23) * 3); return [.23 * k, .095 * k, .035 * k]; }, BONE = [.72, .66, .52];
const tassel = (z, y, len, c = RED) => { const gs = []; for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283, g = new THREE.CylinderGeometry(.0028, .0012, len * (.85 + .15 * Math.sin(i * 5)), 4, 1).translate(0, -len / 2, 0).rotateZ(Math.sin(a) * .16).rotateX(Math.cos(a) * .16).translate(Math.sin(a) * .004, y, z + Math.cos(a) * .004); gs.push(paint(g, c)); } return mergeGeometries(gs); };
function fanLeaf() { // a pleated iron leaf with sharpened ribs
  const n = 26, A = 1.18, metal = [], leaf = []; const at = (i, r, x) => { const a = -A + 2 * A * i / n; return [x, Math.sin(a) * r, Math.cos(a) * r]; }, put = (T, a, b, c, d) => T.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < n; i++) { const x0 = i % 2 ? .007 : -.007, x1 = -x0; put(leaf, at(i, .13, x0 * .4), at(i + 1, .13, x1 * .4), at(i + 1, .345, x1), at(i, .345, x0)); put(metal, at(i, .345, x0), at(i + 1, .345, x1), at(i + 1, .375, x1 * .6), at(i, .375, x0 * .6)); }
  const out = []; for (const [P, c] of [[leaf, (x, y, z) => { const r = Math.hypot(y, z), a = Math.atan2(y, z), f = Math.exp(-((Math.hypot(a * .24 - .05, r - .25) / .045) ** 2)); return [.42 + f * .4, .014 + f * .30, .012 + f * .05]; }], [metal, STEEL]]) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); out.push(paint(g, c)); }
  const ribs = []; for (let i = 0; i <= n; i += 2) { const a = -A + 2 * A * i / n, L = i === 0 || i === n ? .40 : .395; ribs.push(blade([[-.02, .004, -.004, .003], [.13, .005, -.005, .003], [.36, .005, -.005, .003], [L, .0006, -.0006, .0006]], i % 4 ? DARK : STEEL).rotateX(-a)); }
  return { cloth: out[0], steel: mergeGeometries([out[1], ...ribs]) };
}
const SHAPES = {
  sword: () => ({ steel: mergeGeometries([blade([[.05, .017, -.017, .0052], [.70, .0135, -.0135, .004], [.86, .011, -.011, .0032], [.935, .0004, -.0004, .0004]], STEEL), paint(new THREE.SphereGeometry(.03, 12, 8).scale(.55, 1.25, .5).translate(0, 0, .045), GOLD), ball(.018, -.115, GOLD, 1, 1, 1.2), ring(.014, .003, -.09, GOLD)]), wood: mergeGeometries([rod(.0125, .014, -.10, .035, DARK), tassel(-.13, 0, .20)]) }),
  fans: () => { const f = fanLeaf(); return { steel: f.steel, wood: mergeGeometries([rod(.013, .010, -.05, .05, DARK)]), cloth: f.cloth }; },
  guandao: () => ({ steel: mergeGeometries([blade([[1.00, .022, -.028, .009], [1.06, .034, -.066, .009], [1.15, .030, -.104, .0085], [1.25, .030, -.112, .0075], [1.35, .052, -.084, .006], [1.42, .078, -.026, .004], [1.465, .104, .096, .0006]], STEEL, .35), blade([[1.13, .026, .046, .006], [1.17, .028, .092, .004], [1.20, .030, .036, .005]], STEEL), ball(.034, .985, GOLD, .8, 1.1, 1.3), ring(.024, .006, .93, GOLD), blade([[-.62, .014, -.014, .012], [-.66, .012, -.012, .010], [-.74, .0005, -.0005, .0005]], STEEL), ring(.02, .005, -.60, GOLD)]), wood: mergeGeometries([rod(.0165, .0165, -.62, .97, (x, y, z) => { const k = .7 + .3 * Math.sin(z * 60); return [.16 * k, .012 * k, .010 * k]; }), tassel(.93, -.02, .17), tassel(.94, .02, .15)]) }),
  dart: () => ({ steel: mergeGeometries([blade([[-.03, .006, -.006, .006], [.02, .022, -.022, .012], [.13, .0004, -.0004, .0004]], STEEL), ring(.012, .003, -.04, GOLD)]), wood: tassel(-.05, 0, .13) }),
  staff: () => ({ steel: mergeGeometries([rod(.0185, .0185, 1.18, 1.30, GOLD), rod(.0185, .0185, -.55, -.43, GOLD), ring(.019, .004, 1.17, [.6, .3, .1]), ring(.019, .004, -.42, [.6, .3, .1])]), wood: mergeGeometries([rod(.0175, .0175, -.44, 1.19, WOOD), rod(.0195, .0195, -.10, .16, DARK), rod(.0195, .0195, .34, .56, DARK)]) }),
};
const cache = {}, shape = k => cache[k] ||= SHAPES[k]();
/* where the edge starts and ends, and how each one rides when it is put away: bone, place, direction */
const EDGE = { sword: [.12, .93], fans: [.14, .40], guandao: [.98, 1.45], dart: [-.05, .13], staff: [.62, 1.30] }, REST = {
  sword: [[B.chest, V(-.15, 1.53, -.135), V(.50, -.86, -.03)]], staff: [[B.chest, V(-.20, .86, -.15), V(.48, .87, 0)]], guandao: [[B.chest, V(-.22, .78, -.17), V(.46, .88, 0)]], fans: [[B.pelvis, V(-.10, 1.05, -.05), V(-.25, -.95, -.1)], [B.pelvis, V(.10, 1.05, -.05), V(.25, -.95, -.1)]], dart: [[B.pelvis, V(-.13, 1.0, .02), V(-.1, -1, 0)]] };
const LINKS = 26;

/** What a fighter carries. Drawn or put away, it always knows where its edge is. */
export class Arms {
  constructor(f, group) {
    this.f = f; this.group = group; this.id = null; this.out = false; this.made = {}; this.e = [0, 1].map(() => ({ g: V(), b: V(), t: V(), d: V(0, 0, 1) })); this.len = 0; this.hist = []; this.max = 9; this.blood = 0;
    const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o }); this.mat = { steel: std({ metalness: 1, roughness: .20, envMapIntensity: 1.5 }), wood: std({ metalness: 0, roughness: .36 }), cloth: std({ metalness: .25, roughness: .42, side: THREE.DoubleSide }) };
  }
  model(id) {
    if (this.made[id]) return this.made[id]; const s = shape(id), one = () => { const g = new THREE.Group(); for (const k in s) { const m = new THREE.Mesh(s[k], this.mat[k]); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; g.add(m); } g.matrixAutoUpdate = false; this.group.add(g); return g; }, M = { g: ARMS[id].twin ? [one(), one()] : [one()] };
    if (id === 'dart') { M.rope = new THREE.InstancedMesh(new THREE.TorusGeometry(.0125, .0046, 5, 9).scale(1, .72, 1).rotateY(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xc8b48a, metalness: 1, roughness: .28, envMapIntensity: 1.6 }), LINKS * 3); M.rope.frustumCulled = false; M.rope.castShadow = true; M.rope.matrixAutoUpdate = false; this.group.add(M.rope); M.coil = new THREE.Mesh(mergeGeometries([0, 1, 2, 3].map(i => new THREE.TorusGeometry(.05 + i * .002, .0055, 6, 22).rotateY(.12 * i).translate(.006 * i - .01, 0, 0))), M.rope.material); M.coil.matrixAutoUpdate = false; M.coil.castShadow = true; this.group.add(M.coil); }
    return this.made[id] = M;
  }
  /** Give the fighter a weapon to carry (or null) */
  carry(id) { this.id = id; this.blood = 0; this.hist.length = 0; if (id) this.model(id); for (const k in this.made) { const M = this.made[k], on = k === id; for (const g of M.g) g.visible = on; if (M.rope) { M.rope.visible = on; M.coil.visible = on; } } this.mat.steel.color.setRGB(1, 1, 1); }
  bloody() { this.blood = Math.min(1, this.blood + .12); }
  /** The rest-pose point of the hand that holds it */
  hand(i, out) { return this.f.rig.point(B.ha + i * 5, out.copy(FIST_R[i]).add(this.f.rig.r[B.ha + i * 5]), out); }
  pose(dt) {
    if (!this.id) return; const f = this.f, r = f.rig, s = r.scale, M = this.model(this.id), [e0, e1] = EDGE[this.id], W = ARMS[this.id]; this.blood = Math.max(0, this.blood - dt * .012);
    M.g.forEach((g, i) => {
      const e = this.e[i];
      if (!this.out) { const R = REST[this.id][i]; q0.setFromUnitVectors(Z, v1.copy(R[2]).normalize()).premultiply(r.q[R[0]]); r.point(R[0], R[1], v0); g.matrix.compose(v0, q0, v2.setScalar(s)); e.g.copy(v0); e.b.copy(v0); e.t.copy(v0); if (M.rope) { M.rope.visible = false; M.coil.visible = true; M.coil.matrix.copy(g.matrix); g.matrix.scale(v2.setScalar(.9)); } g.matrixWorldNeedsUpdate = true; return; }
      const q = i ? r.wq2 : r.wq; this.hand(i ? 0 : 1, e.g); e.d.copy(Z).applyQuaternion(q); let far = 0;
      if (W.rope) { far = this.rope(dt, M, e, Math.min(this.max, f.P.wl[0]) * s, s); q0.setFromUnitVectors(Z, e.d); g.matrix.compose(v0.copy(e.t), q0, v2.setScalar(s)); e.b.copy(e.t).addScaledVector(e.d, -.22 * s); e.t.addScaledVector(e.d, .1 * s); }
      else { if (!i && f.P.wl[0] > .01) far = Math.min(this.max, f.P.wl[0]) * s; v0.copy(e.g).addScaledVector(e.d, far); g.matrix.compose(v0, q, v2.setScalar(s)); e.b.copy(v0).addScaledVector(e.d, e0 * s); e.t.copy(v0).addScaledVector(e.d, e1 * s); }
      g.matrixWorldNeedsUpdate = true;
    });
    const k = this.blood; this.mat.steel.color.setRGB(1 - .25 * k, 1 - .88 * k, 1 - .9 * k); this.mat.steel.roughness = .20 - .06 * k;
  }
  /** The far links follow where the near ones pointed a moment ago, so the rope whips */
  rope(dt, M, e, len, s) {
    const H = this.hist; H.unshift({ t: 0, d: e.d.clone() }); for (let i = 1; i < H.length; i++) H[i].t += dt; while (H.length > 24 || H.length > 2 && H.at(-2).t > .2) H.pop();
    const at = lag => { for (let i = 1; i < H.length; i++) if (H[i].t >= lag) { const a = H[i - 1], b = H[i]; return v1.copy(a.d).lerp(b.d, (lag - a.t) / Math.max(1e-5, b.t - a.t)); } return v1.copy(H.at(-1).d); };
    M.coil.visible = false; M.rope.visible = true; const n = LINKS * 3, d = v2, step = len / n, p = v0.copy(e.g), taut = this.f.state === 'attack' ? .05 : .11; for (let i = 0; i < n; i++) { d.copy(at(i / n * taut)).normalize(); p.addScaledVector(d, step); q0.setFromUnitVectors(Z, d); m4.compose(p, q0, ONE.setScalar(s * Math.min(1.3, step / .021))); if (i % 2) m4.multiply(TURN); M.rope.setMatrixAt(i, m4); } ONE.setScalar(1); M.rope.instanceMatrix.needsUpdate = true; e.d.copy(d); e.t.copy(p); return len;
  }
  /** The point of the edge nearest to p */
  near(p, i = 0, out = V()) { const e = this.e[i]; v1.subVectors(e.t, e.b); const u = Math.max(0, Math.min(1, v2.subVectors(p, e.b).dot(v1) / Math.max(1e-6, v1.lengthSq()))); return out.copy(e.b).addScaledVector(v1, u); }
}
const TURN = new THREE.Matrix4().makeRotationZ(Math.PI / 2);
