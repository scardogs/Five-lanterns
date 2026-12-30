// Hanging cloth: robe skirts, sash ends and a braid, simulated as points joined by threads.
import * as THREE from 'three';
import { clothMat } from './materials.js';
import { B } from './rig.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), t = V(), d = V(), a = V(), b = V();
class Panel {
  constructor(cols, bone, rig, mat, color, stiff = 1) { // cols: arrays of rest points, top first
    this.c = cols.length; this.r = cols[0].length; this.bone = bone; this.rig = rig; this.top = cols.map(c => c[0]); this.stiff = stiff; const n = this.c * this.r; this.p = []; this.q = []; this.rest = cols.flat(); for (const v of this.rest) { this.p.push(v.clone()); this.q.push(v.clone()); }
    this.link = []; const L = (i, j, k = 1) => this.link.push([i, j, this.rest[i].distanceTo(this.rest[j]), k]); for (let c = 0; c < this.c; c++) for (let r = 0; r < this.r; r++) { const i = c * this.r + r; if (r + 1 < this.r) L(i, i + 1); if (c + 1 < this.c) { L(i, i + this.r); if (r + 1 < this.r) { L(i, i + this.r + 1, .4); L(i + 1, i + this.r, .4); } } if (r + 2 < this.r) L(i, i + 2, .25 * stiff); if (c + 2 < this.c) L(i, i + 2 * this.r, .3); }
    const g = this.g = new THREE.BufferGeometry(), at = (k, s) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * s), s)); at('position', 3); at('normal', 3); at('color', 3); at('rp', 3); at('kind', 1); this.rest.forEach((v, i) => { v.toArray(g.attributes.rp.array, i * 3); g.attributes.color.array.set(color, i * 3); }); const I = []; for (let c = 0; c < this.c - 1; c++) for (let r = 0; r < this.r - 1; r++) { const i = c * this.r + r, j = i + this.r; I.push(i, i + 1, j, j, i + 1, j + 1); } g.setIndex(I);
    this.mesh = new THREE.Mesh(g, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; g.attributes.position.setUsage(THREE.DynamicDrawUsage); g.attributes.normal.setUsage(THREE.DynamicDrawUsage);
  }
  reset() { this.o = null; this.rest.forEach((v, i) => { this.rig.point(this.bone, v, this.p[i]); this.q[i].copy(this.p[i]); }); }
  step(dt, caps, wind) {
    const n = this.p.length, s = this.rig.scale, o = this.rig.p[this.bone]; this.o ||= o.clone(); a.subVectors(o, this.o).multiplyScalar(.5); this.o.copy(o); if (a.lengthSq() < .09) for (let i = 0; i < n; i++) { this.p[i].add(a); this.q[i].add(a); } // carried along part of the way, so cloth trails without floating
    const g = -13 * dt * dt, keep = Math.exp(-3.2 * dt);
    for (let i = 0; i < n; i++) { const p = this.p[i], q = this.q[i]; if (i % this.r === 0) { this.rig.point(this.bone, this.top[i / this.r], p); q.copy(p); continue; } t.subVectors(p, q).multiplyScalar(keep); if (t.lengthSq() > .02) t.setLength(.14); q.copy(p); p.add(t); p.y += g; p.x += wind * dt * dt * (1 + Math.sin(i * 1.7 + wind * 3)); }
    for (let k = 0; k < 5; k++) { for (const [i, j, l, w] of this.link) { const p = this.p[i], q = this.p[j]; d.subVectors(q, p); const m = d.length() || 1e-5, e = (m - l * s) / m * w; const fi = i % this.r === 0, fj = j % this.r === 0; if (fi && fj) continue; if (fi) q.addScaledVector(d, -e); else if (fj) p.addScaledVector(d, e); else { p.addScaledVector(d, e * .5); q.addScaledVector(d, -e * .5); } }
      if (k % 2 === 0) for (let i = 0; i < n; i++) { if (i % this.r === 0) continue; const p = this.p[i]; for (const [A, C, ra, rb] of caps) { d.subVectors(C, A); let u = t.subVectors(p, A).dot(d) / d.lengthSq(); u = u < 0 ? 0 : u > 1 ? 1 : u; t.addScaledVector(d, -u); const m = t.length(), R = ra + (rb - ra) * u; if (m < R && m > 1e-5) p.addScaledVector(t, (R - m) / m); } if (p.y < .012) p.y = .012; } }
  }
  write() { const P = this.g.attributes.position.array, N = this.g.attributes.normal.array, r = this.r; this.p.forEach((v, i) => v.toArray(P, i * 3)); for (let c = 0; c < this.c; c++) for (let k = 0; k < r; k++) { const i = c * r + k; a.subVectors(this.p[k + 1 < r ? i + 1 : i], this.p[k ? i - 1 : i]); b.subVectors(this.p[c + 1 < this.c ? i + r : i], this.p[c ? i - r : i]); a.cross(b).normalize().toArray(N, i * 3); } this.g.attributes.position.needsUpdate = this.g.attributes.normal.needsUpdate = true; }
}
export class Outfit {
  constructor(o, rig, group) {
    this.rig = rig; this.panels = []; this.girth = o.girth || 1; const m = clothMat(THREE.DoubleSide), G = this.girth, add = (cols, bone, color, stiff) => { const p = new Panel(cols, bone, rig, m, color, stiff); this.panels.push(p); group.add(p.mesh); };
    const ribbon = (x, y, z, w, len, n, dz = 0, taper = 0) => [0, 1, 2].map(i => Array.from({ length: n }, (_, k) => V(x + (i - 1) * w * (1 - taper * k / (n - 1)), y - k / (n - 1) * len, z + dz * k / (n - 1))));
    if (o.tails) for (const s of [0, 1]) add(ribbon(.035 + s * .022, 1.03, .062 * G + s * .006, .021, o.tails * (s ? .84 : 1), 9), B.pelvis, o.sash, .6);
    if (o.band) for (const s of [-1, 1]) add(ribbon(s * .012, 1.695, -.132, .017, o.band * (s > 0 ? .82 : 1), 9, -.02), B.head, o.sash, .5);
    if (o.scarf) for (const s of [-1, 1]) add(ribbon(s * .02, 1.50, -.072, .034, o.scarf * (s > 0 ? .8 : 1), 11, -.03), B.chest, o.sash, .5);
    if (o.beard) for (const s of [-1, 0, 1]) add(ribbon(s * .026, 1.575, .098 - Math.abs(s) * .012, .017, o.beard * (s ? .72 : 1), 9, .03, .8), B.head, o.hairCol, 1.2);
    if (o.braid) add(ribbon(0, 1.62, -.118, .02, o.braid, 12, -.02, .5), B.head, o.hairCol, 1.4);
  }
  caps() { const p = this.rig.p, s = this.rig.scale * this.girth; return [0, 1].flatMap(i => { const h = 15 + i * 5; return [[p[h], p[h + 2], .062 * s, .055 * s], [p[h + 2], p[h + 4], .055 * s, .05 * s]]; }).concat([[p[0], p[3], .062 * s, .062 * s]]); }
  reset() { this.stale = true; this.settle(); } // laid out again on the first frame, once the new pose is in place
  settle() { for (const p of this.panels) p.reset(); for (let i = 0; i < 40; i++) this.update(1 / 60, 0); }
  update(dt, wind) { const n = Math.max(1, Math.round(dt * 90)), c = this.caps(); for (const p of this.panels) { for (let i = 0; i < n; i++) p.step(dt / n, c, wind); p.write(); } }
}
