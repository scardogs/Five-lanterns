// The skeleton. Poses give targets for hips, hands and feet; two-bone inverse kinematics finds the joints.
import * as THREE from 'three';
import { clamp } from './shared.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), A = Math.SQRT1_2;
export const J = { pelvis: V(0, .97, 0), spine: V(0, 1.08, -.005), chest: V(0, 1.24, -.01), neck: V(0, 1.50, -.015), head: V(0, 1.585, -.005) };
export const UA = .285, FA = .262, TH = .42, SH = .425, ANK = .085, BALL = .13;
export const SHO = [V(.135, 1.43, -.01), V(-.135, 1.43, -.01)], ARM = [V(A, -A, 0), V(-A, -A, 0)], HIP = [V(.062, .93, 0), V(-.062, .93, 0)];
const KNE = [V(.068, .51, .012), V(-.068, .51, .012)], ANKLE = [V(.072, ANK, -.015), V(-.072, ANK, -.015)];
export const B = { pelvis: 0, spine: 1, chest: 2, neck: 3, head: 4, sh: 5, ua: 6, el: 7, fa: 8, ha: 9, hip: 15, th: 16, kn: 17, sn: 18, ft: 19, side: 5, count: 25 };
export const wristRest = s => SHO[s].clone().addScaledVector(ARM[s], UA + FA);
const mx = new THREE.Matrix4(), X = V(), Y = V(), Z = V();
function basis(dir, pole) { Y.copy(dir).normalize(); Z.copy(pole).addScaledVector(Y, -pole.dot(Y)); if (Z.lengthSq() < 1e-6) Z.set(Y.y, -Y.x, .01); Z.normalize(); X.crossVectors(Y, Z); return new THREE.Quaternion().setFromRotationMatrix(mx.makeBasis(X, Y, Z)); }
const back = V(0, 0, -1), fwd = V(0, 0, 1);
const restArm = ARM.map(a => basis(a, back).invert()), restTh = [0, 1].map(s => basis(V().subVectors(KNE[s], HIP[s]), fwd).invert()), restSh = [0, 1].map(s => basis(V().subVectors(ANKLE[s], KNE[s]), fwd).invert());
export const handBasis = s => basis(ARM[s], back);
const handX = [0, 1].map(s => V(1, 0, 0).applyQuaternion(basis(ARM[s], back)));
const eul = new THREE.Euler(), UP = V(0, 1, 0), RX = V(1, 0, 0);
const ypr = (y, p, r, root) => new THREE.Quaternion().setFromEuler(eul.set(p, y, r, 'YXZ')).premultiply(root);
const half = (a, b) => new THREE.Quaternion().slerpQuaternions(a, b, .5);

export class Rig {
  constructor() {
    this.q = Array.from({ length: B.count }, () => new THREE.Quaternion()); this.p = Array.from({ length: B.count }, () => V());
    this.r = [J.pelvis, J.spine, J.chest, J.neck, J.head]; for (const s of [0, 1]) this.r.push(SHO[s], SHO[s], SHO[s].clone().addScaledVector(ARM[s], UA), SHO[s].clone().addScaledVector(ARM[s], UA), wristRest(s)); for (const s of [0, 1]) this.r.push(HIP[s], HIP[s], KNE[s], KNE[s], ANKLE[s]);
    this.bones = this.r.map(() => { const b = new THREE.Bone(); b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; return b; });
    this.skeleton = new THREE.Skeleton(this.bones, this.r.map(() => new THREE.Matrix4())); this.root = new THREE.Matrix4(); this.rootQ = new THREE.Quaternion(); this.scale = 1; this.tip = [V(), V(), V(), V()];
    this.ground = [V(), V()]; this.hold = null; this.wq = new THREE.Quaternion(); this.wq2 = new THREE.Quaternion(); // hold: { grip: [usual, nearest, furthest] } when both hands are on one shaft
  }
  /** Where the left hand takes the shaft: at its usual place, or slid along to where the arm can reach */
  second(S, free, s) {
    const [g, a, b] = this.hold.grip, d = V(0, 0, 1).applyQuaternion(this.wq), o = this.p[B.ha + 5].clone().addScaledVector(V().copy(ARM[1]).applyQuaternion(this.q[B.ha + 5]), .046 * s), L = (UA + FA + .05) * s; let best = null, bd = 9;
    for (let k = 0; k <= 8; k++) { const u = k % 2 ? g + (b - g) * (k + 1) / 8 : g + (a - g) * k / 8, p = o.clone().addScaledVector(d, u * s), m = p.distanceTo(S); if (m < L) { best = p; bd = 0; break; } if (m < bd) { bd = m; best = p; } }
    if (bd > L + .10 * s) return free; return best.addScaledVector(V().subVectors(best, S).normalize(), -.046 * s);
  }
  set(i, q, p) { this.q[i].copy(q); this.p[i].copy(p); }
  /** Where a point of the rest pose ends up when it is carried by bone i */
  point(i, v, out = V()) { return out.copy(v).sub(this.r[i]).multiplyScalar(this.scale).applyQuaternion(this.q[i]).add(this.p[i]); }
  /** P: pose object (see moves.js). feet: [{pos,yaw,pitch}] in world space */
  solve(P, x, y, z, yaw, scale, feet, flip) {
    const s = this.scale = scale, R = this.rootQ.setFromAxisAngle(UP, yaw), off = (a, b, q) => V().subVectors(a, b).multiplyScalar(s).applyQuaternion(q);
    this.root.compose(V(x, y, z), R, V(s, s, s));
    // somersaults: the whole body turns about its middle
    let F = null; const pv = V(x, y + .98 * s, z); if (flip && (flip[0] || flip[1])) { F = R.clone().multiply(new THREE.Quaternion().setFromEuler(eul.set(flip[0], 0, flip[1], 'XYZ'))).multiply(R.clone().invert()); mx.compose(pv, F, V(1, 1, 1)); this.root.premultiply(new THREE.Matrix4().makeTranslation(-pv.x, -pv.y, -pv.z)).premultiply(mx); R.premultiply(F); }
    const w = a => V(a[0], a[1], a[2]).applyMatrix4(this.root), d = a => V(a[0], a[1], a[2]).applyQuaternion(R).normalize();
    const ank = [], fq = []; for (const i of [0, 1]) { const f = feet[i], q = new THREE.Quaternion().setFromAxisAngle(UP, f.yaw), t = new THREE.Quaternion().setFromAxisAngle(RX, f.pitch); fq[i] = q.clone().multiply(t); ank[i] = V(0, ANK, -BALL).applyQuaternion(t).add(V(0, 0, BALL)).applyQuaternion(q).multiplyScalar(s).add(f.pos); if (F) { ank[i].sub(pv).applyQuaternion(F).add(pv); fq[i].premultiply(F); } }
    const pq = ypr(...P.pr, R), cq = ypr(...P.c, R), hq = ypr(...P.h, R), pp = w(P.p), L = (TH + SH) * s * .992;
    for (const i of [0, 1]) { const h = pp.clone().add(off(HIP[i], J.pelvis, pq)), dx = h.x - ank[i].x, dz = h.z - ank[i].z, m = Math.min(Math.hypot(dx, dz), L * .97), top = ank[i].y + Math.sqrt(L * L - m * m); if (h.y > top) pp.y -= (h.y - top) * (1 - P[i ? 'gR' : 'gL'][0]); }
    const sq = half(pq, cq), nq = half(cq, hq), sp = pp.clone().add(off(J.spine, J.pelvis, pq)), ch = sp.clone().add(off(J.chest, J.spine, sq)), nk = ch.clone().add(off(J.neck, J.chest, cq)), hd = nk.clone().add(off(J.head, J.neck, nq));
    this.set(0, pq, pp); this.set(1, sq, sp); this.set(2, cq, ch); this.set(3, nq, nk); this.set(4, hq, hd);
    if (this.hold) { this.wq.setFromEuler(eul.set(-P.wa[1], P.wa[0], P.wa[2], 'YXZ')).premultiply(R); this.wq2.setFromEuler(eul.set(-P.wb[1], P.wb[0], P.wb[2], 'YXZ')).premultiply(R); }
    for (const i of [1, 0]) {
      const c = i ? 'R' : 'L', k = 5 + i * 5, S = ch.clone().add(off(SHO[i], J.chest, cq)), T = !i && this.hold?.grip ? this.second(S, w(P.L), s) : w(P[c]), to = T.clone().sub(S), want = to.length(); S.addScaledVector(to, Math.min(.055 * s, Math.max(0, want - .30 * s) * .16) / Math.max(want, .01)); to.copy(T).sub(S);
      const a = UA * s, b = FA * s, D = clamp(to.length(), .12 * s, (a + b) * .992); to.normalize(); const pole = d(P['e' + c]); pole.addScaledVector(to, -pole.dot(to)).normalize(); const ca = (a * a + D * D - b * b) / (2 * a * D), E = S.clone().addScaledVector(to, a * ca).addScaledVector(pole, a * Math.sqrt(Math.max(0, 1 - ca * ca))), W = S.clone().addScaledVector(to, D);
      const uq = basis(V().subVectors(E, S), pole).multiply(restArm[i]), eq = basis(V().subVectors(W, E), pole).multiply(restArm[i]), [roll, flex, dev] = P['w' + c];
      const wq = eq.clone().multiply(new THREE.Quaternion().setFromAxisAngle(ARM[i], i ? -roll : roll)).multiply(new THREE.Quaternion().setFromAxisAngle(handX[i], flex)); if (dev) wq.multiply(new THREE.Quaternion().setFromAxisAngle(back, i ? -dev : dev));
      this.set(k, half(cq, uq), S); this.set(k + 1, uq, S); this.set(k + 2, half(uq, eq), E); this.set(k + 3, eq, E); this.set(k + 4, wq, W); this.tip[i].copy(ARM[i]).multiplyScalar(.09 * s).applyQuaternion(wq).add(W);
      const h = 15 + i * 5, H = pp.clone().add(off(HIP[i], J.pelvis, pq)), t2 = ank[i].clone().sub(H), a2 = TH * s, b2 = SH * s, D2 = clamp(t2.length(), .2 * s, (a2 + b2) * .998); t2.normalize(); const kp = d(P['k' + c]); kp.addScaledVector(t2, -kp.dot(t2)).normalize(); const cb = clamp((a2 * a2 + D2 * D2 - b2 * b2) / (2 * a2 * D2), -1, 1), K = H.clone().addScaledVector(t2, a2 * cb).addScaledVector(kp, a2 * Math.sqrt(Math.max(0, 1 - cb * cb))), N = H.clone().addScaledVector(t2, D2);
      const tq = basis(V().subVectors(K, H), kp).multiply(restTh[i]), nq2 = basis(V().subVectors(N, K), kp).multiply(restSh[i]);
      this.set(h, half(pq, tq), H); this.set(h + 1, tq, H); this.set(h + 2, half(tq, nq2), K); this.set(h + 3, nq2, K); this.set(h + 4, fq[i], N); this.tip[2 + i].set(0, -.05, .10).multiplyScalar(s).applyQuaternion(fq[i]).add(N);
    }
    const S1 = V(s, s, s); for (let i = 0; i < B.count; i++) { const m = this.bones[i].matrixWorld; m.compose(this.p[i], this.q[i], S1); mx.makeTranslation(-this.r[i].x, -this.r[i].y, -this.r[i].z); m.multiply(mx); }
  }
}
