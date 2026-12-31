// Loose cloth: skirts, coat tails, wide sleeves, capes, sashes, scarves, beards and braids.
// Points joined by threads (position-based dynamics) at a fixed 120 steps a second (60 on the lighter settings), whatever the frame rate or slow motion.
import * as THREE from 'three';
import { B } from './rig.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), tmp = V(), tm2 = V(), GR = 11.5;

/** How finely cloth is worked out: seconds a step, passes a step, and points drawn between points (2 smooth, 1 none). skip: only note the time that passes, for the frames that are never drawn. */
let H = 1 / 120, PASS = 6;
export const CLOTH = { skip: false, set([rate, passes]) { H = 1 / rate; PASS = passes; } };

class Sheet {
  /** def: { cols: rest points, top first; bone; pins(k): which rows are sewn on; edge [left, bottom, right]; lay: how far it rides above the layer below } */
  constructor(def, rig) {
    const c = this.c = def.cols.length, r = this.r = def.cols[0].length, n = this.n = c * r; Object.assign(this, { rig, bone: def.bone, kind: def.kind, lay: def.lay || 0, arm: def.arm ?? -1, drag: def.drag || 1, stiff: def.stiff || 1, thin: def.thin || 0 });
    this.rest = def.cols.flat(); this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.nr = new Float32Array(n * 3); this.w = new Float32Array(n).fill(1); this.pin = []; this.pt = [];
    for (let i = 0; i < n; i++) if ((def.pins || (k => k === 0))(i % r)) { this.w[i] = 0; this.pin.push(i); }
    this.pa = new Float32Array(this.pin.length * 3); this.pb = new Float32Array(this.pin.length * 3); this.bent = this.pin.map(i => this.rest[i].clone());
    const L = [], add = (i, j, k) => { if (this.w[i] + this.w[j] > 0) L.push([i, j, this.rest[i].distanceTo(this.rest[j]), k]); };
    for (let a = 0; a < c; a++) for (let k = 0; k < r; k++) { const i = a * r + k; if (k + 1 < r) add(i, i + 1, 1); if (a + 1 < c) { add(i, i + r, .9); if (k + 1 < r) { add(i, i + r + 1, .35); add(i + 1, i + r, .35); } } if (k + 2 < r) add(i, i + 2, .12 * this.stiff); if (a + 2 < c) add(i, i + 2 * r, .10 * this.stiff); }
    this.li = new Uint16Array(L.length * 2); this.ll = new Float32Array(L.length); this.lk = new Float32Array(L.length); L.forEach((l, i) => { this.li[i * 2] = l[0]; this.li[i * 2 + 1] = l[1]; this.ll[i] = l[2]; this.lk[i] = l[3]; });
    // a free point can never be further from its seam than the cloth between them is long
    this.ta = new Int16Array(n).fill(-1); this.tl = new Float32Array(n); for (let a = 0; a < c; a++) for (let k = 0; k < r; k++) { const i = a * r + k; if (!this.w[i]) continue; let best = 1e9; for (const dir of [-1, 1]) { let s = 0, j = k; while (j + dir >= 0 && j + dir < r) { s += this.rest[a * r + j].distanceTo(this.rest[a * r + j + dir]); j += dir; if (!this.w[a * r + j]) { if (s < best) { best = s; this.ta[i] = a * r + j; } break; } } } this.tl[i] = best; }
    // the same threads, made ready for the inner loop: where each end is, and how the pull is shared
    const m = L.length; this.ia = new Int32Array(m); this.ib = new Int32Array(m); this.ka = new Float64Array(m); this.kb = new Float64Array(m); for (let l = 0; l < m; l++) { const i = this.li[l * 2], j = this.li[l * 2 + 1], q = this.lk[l] / (this.w[i] + this.w[j]); this.ia[l] = i * 3; this.ib[l] = j * 3; this.ka[l] = q * this.w[i]; this.kb[l] = q * this.w[j]; }
    this.def = def; this.fine(2);
  }
  /** What gets drawn has twice the points, on a smooth curve through these (or, with 1, just these) */
  fine(k) { this.k = k; this.C = (this.c - 1) * k + 1; this.R = (this.r - 1) * k + 1; this.N = this.C * this.R; }
  seat(out, body) { const { pin, rig, bone, bent, rest } = this; for (let k = 0; k < pin.length; k++) { body ? body.shift(rest[pin[k]], bent[k]) : bent[k].copy(rest[pin[k]]); rig.point(bone, bent[k], tmp); out[k * 3] = tmp.x; out[k * 3 + 1] = tmp.y; out[k * 3 + 2] = tmp.z; } }
  reset() { for (let i = 0; i < this.n; i++) { this.rig.point(this.bone, this.rest[i], tmp); this.p.set([tmp.x, tmp.y, tmp.z], i * 3); } this.q.set(this.p); this.v.fill(0); this.seat(this.pb); this.pa.set(this.pb); this.ox = null; }
  step(u, caps, nc, wx, wz, carry) {
    const { p, q, v, w, n, ll, ia, ib, ka, kb, pin, pa, pb, ta, tl, rig, nr } = this, s = rig.scale, damp = Math.exp(-1.1 * H), cd = 2.1 * this.drag * H;
    if (this.odd = !this.odd) this.normals();
    // only the parts of the body this piece could touch
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (let k = 0; k < n * 3; k += 3) { const x = p[k], y = p[k + 1], z = p[k + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    let near = 0; const use = this.use ||= new Int32Array(16); for (let c0 = 0; c0 < nc; c0++) { const o = c0 * 14, own = caps[o + 13], m = Math.max(caps[o + 7], caps[o + 8]) + .14; if (this.arm >= 0 && own >= 0 && own !== this.arm) continue; const ax = caps[o], ay = caps[o + 1], az = caps[o + 2], bx = ax + caps[o + 3], by = ay + caps[o + 4], bz = az + caps[o + 5]; if (Math.max(ax, bx) + m < x0 || Math.min(ax, bx) - m > x1 || Math.max(ay, by) + m < y0 || Math.min(ay, by) - m > y1 || Math.max(az, bz) + m < z0 || Math.min(az, bz) - m > z1) continue; use[near++] = o; }
    for (let i = 0; i < n; i++) { const k = i * 3; q[k] = p[k]; q[k + 1] = p[k + 1]; q[k + 2] = p[k + 2]; if (!w[i]) continue;
      p[k] += carry.x; p[k + 1] += carry.y; p[k + 2] += carry.z; q[k] += carry.x; q[k + 1] += carry.y; q[k + 2] += carry.z;
      let x = v[k] * damp, y = v[k + 1] * damp - GR * H, z = v[k + 2] * damp; const gust = 1 + .5 * Math.sin(i * .9 + this.clock * 5), a = nr[k], b = nr[k + 1], e = nr[k + 2], f = (a * (wx * gust - x) - b * y + e * (wz * gust - z)); const push = Math.max(-.5, Math.min(.5, f * cd * 2.2)); x += a * push - x * cd * .35; y += b * push - y * cd * .25; z += e * push - z * cd * .35; // air catches the flat of the cloth
      const sp = Math.sqrt(x * x + y * y + z * z), top = 11; if (sp > top) { x *= top / sp; y *= top / sp; z *= top / sp; } p[k] += x * H; p[k + 1] += y * H; p[k + 2] += z * H; }
    for (let k = 0; k < pin.length; k++) { const i = pin[k] * 3; for (let a = 0; a < 3; a++) p[i + a] = pa[k * 3 + a] + (pb[k * 3 + a] - pa[k * 3 + a]) * u; }
    const m = ll.length, end = PASS - 1;
    for (let it = 0; it <= end; it++) {
      for (let l = 0; l < m; l++) { const a = ia[l], b = ib[l], ax = p[a], ay = p[a + 1], az = p[a + 2], bx = p[b], by = p[b + 1], bz = p[b + 2], x = bx - ax, y = by - ay, z = bz - az, d = Math.sqrt(x * x + y * y + z * z) || 1e-6, e = 1 - ll[l] * s / d, f = e * ka[l], g = e * kb[l]; p[a] = ax + x * f; p[a + 1] = ay + y * f; p[a + 2] = az + z * f; p[b] = bx - x * g; p[b + 1] = by - y * g; p[b + 2] = bz - z * g; }
      for (let i = 0; i < n; i++) { const t = ta[i]; if (t < 0) continue; const a = t * 3, b = i * 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], d = Math.sqrt(x * x + y * y + z * z), M = tl[i] * s * 1.01; if (d > M) { const e = M / d; p[b] = p[a] + x * e; p[b + 1] = p[a + 1] + y * e; p[b + 2] = p[a + 2] + z * e; } }
      if (it === end || it & 1 && it < end - 1 || it & 1 && end & 1) this.collide(caps, near, it === end);
    }
    for (let i = 0; i < n; i++) { if (!w[i]) continue; const k = i * 3; v[k] = (p[k] - q[k]) / H; v[k + 1] = (p[k + 1] - q[k + 1]) / H; v[k + 2] = (p[k + 2] - q[k + 2]) / H; if (!(Math.abs(v[k] + v[k + 1] + v[k + 2]) < 1e4)) { this.bad = true; } }
  }
  /** Keep out of legs, trunk, arms, head and floor. Whatever cloth touches drags it along. */
  collide(caps, nc, last) {
    const { p, q, w, n, use } = this, lay = this.lay * this.rig.scale;
    for (let i = 0; i < n; i++) { if (!w[i]) continue; const k = i * 3; let x = p[k], y = p[k + 1], z = p[k + 2];
      for (let c = 0; c < nc; c++) { const o = use[c], ax = caps[o], ay = caps[o + 1], az = caps[o + 2], dx = caps[o + 3], dy = caps[o + 4], dz = caps[o + 5], X = x - ax, Y = y - ay, Z = z - az; let t = (X * dx + Y * dy + Z * dz) * caps[o + 6]; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = X - dx * t, ey = Y - dy * t, ez = Z - dz * t, R = caps[o + 7] + (caps[o + 8] - caps[o + 7]) * t + lay, d2 = ex * ex + ey * ey + ez * ez; if (d2 >= R * R || d2 < 1e-10) continue; const d = Math.sqrt(d2), e = (R - d) / d; x += ex * e; y += ey * e; z += ez * e;
        if (last) { x += (caps[o + 9] - (x - q[k])) * .16; y += (caps[o + 10] - (y - q[k + 1])) * .10; z += (caps[o + 11] - (z - q[k + 2])) * .16; } }
      if (y < .014 + lay * .4) { y = .014 + lay * .4; x += (q[k] - x) * .35; z += (q[k + 2] - z) * .35; }
      p[k] = x; p[k + 1] = y; p[k + 2] = z; }
  }
  normals() { const { p, nr, c, r } = this; for (let a = 0; a < c; a++) for (let k = 0; k < r; k++) { const i = (a * r + k) * 3, d = k + 1 < r ? i + 3 : i, u = k ? i - 3 : i, R = a + 1 < c ? i + r * 3 : i, L = a ? i - r * 3 : i, ax = p[d] - p[u], ay = p[d + 1] - p[u + 1], az = p[d + 2] - p[u + 2], bx = p[R] - p[L], by = p[R + 1] - p[L + 1], bz = p[R + 2] - p[L + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.sqrt(x * x + y * y + z * z) || 1; nr[i] = x / l; nr[i + 1] = y / l; nr[i + 2] = z / l; } }
  /** A blow lands nearby: throw the cloth */
  hit(at, dir, pow, rad = .42) { const { p, v, w, n } = this; for (let i = 0; i < n; i++) { if (!w[i]) continue; const k = i * 3, x = p[k] - at.x, y = p[k + 1] - at.y, z = p[k + 2] - at.z, f = Math.exp(-(x * x + y * y + z * z) / (rad * rad)) * pow; v[k] += dir.x * f + x * f * 2; v[k + 1] += (dir.y + .45) * f; v[k + 2] += dir.z * f + z * f * 2; } }
  write(P, N, at, ahead) { // smooth: twice the points, on a Catmull-Rom curve
    const { p, v, w, c, r, C, R, pin, pb } = this, g = this.g ||= new Float32Array(this.n * 3), mid = this.m ||= new Float32Array(c * R * 3); for (let i = 0; i < this.n * 3; i++) g[i] = p[i] + (w[i / 3 | 0] ? v[i] * ahead : 0); for (let k = 0; k < pin.length; k++) { const i = pin[k] * 3; g[i] = pb[k * 3]; g[i + 1] = pb[k * 3 + 1]; g[i + 2] = pb[k * 3 + 2]; }
    const S = R * 3; if (this.k === 1) P.set(g, at); else {
    for (let a = 0; a < c; a++) for (let k = 0; k < R; k++) for (let x = 0; x < 3; x++) { const j = k >> 1, o = (a * r + j) * 3 + x; mid[(a * R + k) * 3 + x] = k & 1 ? (g[o] + g[o + 3]) * .5625 - ((j ? g[o - 3] : 2 * g[o] - g[o + 3]) + (j + 2 < r ? g[o + 6] : 2 * g[o + 3] - g[o])) * .0625 : g[o]; }
    for (let a = 0; a < C; a++) for (let k = 0; k < S; k++) { const j = a >> 1, o = j * S + k; P[at + a * S + k] = a & 1 ? (mid[o] + mid[o + S]) * .5625 - ((j ? mid[o - S] : 2 * mid[o] - mid[o + S]) + (j + 2 < c ? mid[o + 2 * S] : 2 * mid[o + S] - mid[o])) * .0625 : mid[o]; }
    }
    for (let a = 0; a < C; a++) for (let k = 0; k < R; k++) { const i = at + (a * R + k) * 3, d = k + 1 < R ? i + 3 : i, u = k ? i - 3 : i, Q = a + 1 < C ? i + S : i, L = a ? i - S : i, ax = P[d] - P[u], ay = P[d + 1] - P[u + 1], az = P[d + 2] - P[u + 2], bx = P[Q] - P[L], by = P[Q + 1] - P[L + 1], bz = P[Q + 2] - P[L + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, l = Math.sqrt(x * x + y * y + z * z) || 1; N[i] = x / l; N[i + 1] = y / l; N[i + 2] = z / l; }
  }
}
export class Outfit {
  constructor(o, rig, group, body) {
    this.rig = rig; this.body = body; this.girth = o.girth || 1; const G = this.girth, T = body.tailor, defs = [...T.loose], g8 = G ** .75; this.legR = [.068 + Math.max(0, T.w.baggy || 0) * 1.4, .056 + Math.max(0, T.w.baggy || 0) * .7].map(v => v * g8 + (G > 1.3 ? .012 : 0));
    const ribbon = (x, y, z, w, len, n, dz = 0, taper = 0, back = 0) => [0, 1, 2].map(i => { i = back ? 2 - i : i; return Array.from({ length: n }, (_, k) => V(x + (i - 1) * w * (1 - taper * k / (n - 1)), y - k / (n - 1) * len, z + dz * k / (n - 1))); });
    const belt = { c: T.w.belt || o.sash, t: (T.w.belt || o.sash).map(v => v * .35), m: [.62, .42, .13], p: 0, s: .75 }, hair = { c: o.hairCol || [.015, .013, .012], t: [0, 0, 0], m: [0, 0, 0], p: 0, s: .4, k: 1 }, add = (kind, cols, bone, style, lay, stiff, edge = [0, 1, 0]) => defs.push({ kind, cols, bone, style, lay, stiff, edge, thin: 1, pins: k => k === 0 });
    if (o.tails) for (const s of [0, 1]) add('tail', ribbon(.032 + s * .022, T.by - .008, (T.frontZ || .06) + .024 + s * .006, .024, o.tails * (s ? .84 : 1), 10), B.pelvis, belt, .024 + s * .005, 1);
    if (o.band) for (const s of [-1, 1]) add('tail', ribbon(s * .012, 1.695, -.150, .019, o.band * (s > 0 ? .82 : 1), 11, -.02, 0, 1), B.head, { ...belt, c: o.sash }, .030, .8);
    if (o.scarf) for (const s of [-1, 1]) add('tail', ribbon(s * .026, 1.505, -.108, .036, o.scarf * (s > 0 ? .8 : 1), 12, -.03, 0, 1), B.chest, { ...belt, c: o.sash }, .034, .8);
    if (o.beard) for (const s of [-1, 0, 1]) add('hair', ribbon(s * .026, 1.575, .104 - Math.abs(s) * .012, .017, o.beard * (s ? .72 : 1), 9, .03, .8), B.head, hair, .030, 2, [0, 0, 0]);
    if (o.braid) add('hair', ribbon(0, 1.62, T.w.hood ? -.16 : -.124, .022, o.braid, 12, -.02, .5, 1), B.head, hair, .036, 2.4, [0, 0, 0]);
    this.sheets = defs.map(d => new Sheet(d, rig)); for (const s of this.sheets) s.clock = Math.random() * 9; this.pend = 0; this.weave(2);
    this.mesh = new THREE.Mesh(this.geo, body.hangM); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; group.add(this.mesh);
    this.sew(T); this.caps = new Float32Array(16 * 14); this.now = new Float32Array(16 * 6); this.was = new Float32Array(16 * 6); this.rad = []; this.acc = 0; this.last = null; this.panels = this.sheets;
  }
  /** Make what is drawn, with k - 1 points between each two of the simulation's */
  weave(k) {
    if (this.k === k) return; this.k = k; const old = this.geo; let n = 0; for (const s of this.sheets) { s.fine(k); s.at = n * 3; n += s.N; }
    const geo = this.geo = new THREE.BufferGeometry(), arr = {}, at = (k, s) => { arr[k] = new Float32Array(n * s); geo.setAttribute(k, new THREE.BufferAttribute(arr[k], s)); }; at('position', 3); at('normal', 3); at('color', 3); at('rp', 3); at('c2', 3); at('c3', 3); at('wk', 4); at('guv', 2); const I = [];
    for (const s of this.sheets) { const { C, R, r } = s, st = s.def.style, e = s.def.edge, base = s.at / 3, wide = s.thin ? .0055 : s.kind === 'cape' ? .020 : .024; let U = 0; const rest = s.rest, row = k => s.kind === 'sleeve' ? k : Math.min(r - 1, Math.max(1, r * .6 | 0));
      const us = []; for (let a = 0; a < s.c; a++) { if (a) U += rest[a * r + row(r - 1)].distanceTo(rest[(a - 1) * r + row(r - 1)]); us.push(U); }
      for (let a = 0; a < C; a++) { let v = 0; const j = a / s.k | 0, f = a % s.k ? .5 : 0, u = us[j] + (f ? (us[j + 1] - us[j]) * .5 : 0); const col = Math.min(s.c - 1, j), lens = [0]; for (let k = 1; k < r; k++) lens.push(lens[k - 1] + rest[col * r + k].distanceTo(rest[col * r + k - 1])); const total = lens[r - 1];
        for (let k = 0; k < R; k++) { const i = base + a * R + k, q = k / s.k | 0, h = k % s.k ? .5 : 0; v = lens[q] + (h ? (lens[q + 1] - lens[q]) * .5 : 0); const A0 = rest[col * r + q], A1 = rest[Math.min(s.c - 1, col + (f ? 1 : 0)) * r + Math.min(r - 1, q + (h ? 1 : 0))]; arr.rp.set([(A0.x + A1.x) / 2, (A0.y + A1.y) / 2, (A0.z + A1.z) / 2], i * 3); arr.color.set(st.c, i * 3); arr.c2.set(st.t, i * 3); arr.c3.set(st.m, i * 3);
          let d = 9; if (s.kind === 'sleeve') d = (U - u) / .030; else { if (e[0]) d = Math.min(d, u / wide); if (e[2]) d = Math.min(d, (U - u) / wide); if (e[1]) d = Math.min(d, (total - v) / (s.thin ? .016 : wide * 1.3)); if (s.thin && e[1]) d = Math.min(d, u / wide, (U - u) / wide); } arr.wk.set([Math.min(4, Math.max(0, d)), st.p, st.s, st.k || 0], i * 4); arr.guv.set(s.kind === 'sleeve' ? [u, v] : [u, -v], i * 2); } }
      for (let a = 0; a < C - 1; a++) for (let k = 0; k < R - 1; k++) { const i = base + a * R + k, j = i + R; if (a + k & 1) I.push(i, i + 1, j, j, i + 1, j + 1); else I.push(i, i + 1, j + 1, i, j + 1, j); } }
    geo.setIndex(new THREE.BufferAttribute(new Uint32Array(I), 1)); geo.attributes.position.setUsage(THREE.DynamicDrawUsage); geo.attributes.normal.setUsage(THREE.DynamicDrawUsage); this.arr = arr;
    if (this.mesh) { this.mesh.geometry = geo; old.dispose(); if (this.last) this.write(0); }
  }
  sew(T) {
    // neighbouring skirt panels are sewn together from the waist to above the knee, and open below
    this.sewn = []; const sk = this.sheets.filter(s => s.def.span); for (const a of sk) for (const b of sk) { if (a === b) continue; const gap = b.def.span[0] - a.def.span[1], g2 = gap + Math.PI * 2; if (!(gap <= .02 && gap > -1.2) && !(g2 <= .02 && g2 > -1.2)) continue; const up = (T.w.slit ?? .62) * a.r; for (let k = 1; k < up; k++) for (const [A, B2, c] of [[a, b, a.c - 1], [b, a, 0]]) { const i = c * A.r + k; let best = 9, j = 0; if (k >= A.r) continue; B2.rest.forEach((v, q) => { const d = v.distanceTo(A.rest[i]); if (B2.w[q] && d < best) { best = d; j = q; } }); if (best < .09) this.sewn.push([A, i * 3, B2, j * 3, best + .008]); } }
  }
  /** The body as rounded cones: [from, to, radii, owner arm or -1] */
  body0(out) {
    const p = this.rig.p, s = this.rig.scale, G = this.girth, g8 = G ** .75, rig = this.rig, [r0, r1] = this.legR; let n = 0; const add = (a, b, ra, rb, own = -1) => { out.set([a.x, a.y, a.z, b.x, b.y, b.z], n * 6); this.rad[n] = [ra * s, rb * s, own]; n++; }, belly = this.body.tailor.w && this.girth > 1.3;
    for (const i of [0, 1]) { const h = 15 + i * 5; tmp.copy(p[h]).lerp(p[h + 2], .14); add(tmp, p[h + 2], r0, r0 * .96); add(p[h + 2], p[h + 4], r0 * .94, r1); const toe = rig.tip[2 + i]; add(p[h + 4], toe, .054 * g8 ** .6, .048 * g8 ** .6); }
    add(p[0], p[2], (belly ? .135 : .080) * (belly ? 1 : G), (belly ? .125 : .088) * (belly ? 1 : G)); add(p[2], p[3], .094 * G, .070 * G);
    tmp.set(0, 1.668, 0); rig.point(B.head, tmp, tm2); add(tm2, tm2, .136, .136);
    for (const i of [0, 1]) { const u = 5 + i * 5; add(p[u + 1], p[u + 2], .062 * G, .050 * G, i); add(p[u + 3], p[u + 4], .043 * G, .040 * G, i); }
    return n;
  }
  reset() { this.stale = true; this.last = null; } // laid out again on the first frame, once the new pose is in place
  settle() {
    for (const p of this.sheets) p.reset(); this.nc = this.body0(this.now); this.last = this.rig.p[0].clone(); this.acc = 0;
    { const { rig } = this, keep = rig.p.map(v => v.clone()), tips = rig.tip.map(v => v.clone()), at = this.now.slice(); for (let i = 5; i < B.count; i++) rig.point(i < 15 ? B.chest : B.pelvis, rig.r[i], rig.p[i]); for (const i of [0, 1]) rig.point(B.pelvis, tmp.set(i ? -.074 : .074, .03, .13), rig.tip[2 + i]); this.body0(this.was); keep.forEach((v, i) => rig.p[i].copy(v)); tips.forEach((v, i) => rig.tip[i].copy(v)); this.now.set(at); } // dress them standing straight, then let the legs move into the stance under the cloth
    const calm = V(0, 0, 0), all = Math.round((H > .012 ? .5 : .75) / H), arrive = all * 2 / 3; for (let i = 0; i < all; i++) this.run(Math.min(1, i / arrive), Math.min(1, (i + 1) / arrive), 0, 0, calm); this.was.set(this.now); for (const p of this.sheets) p.v.fill(0); this.write(0); }
  run(u0, u1, wx, wz, carry) { const { caps, now, was, rad, nc } = this; for (let c = 0; c < nc; c++) { const o = c * 14, k = c * 6; for (let a = 0; a < 3; a++) { const A = was[k + a] + (now[k + a] - was[k + a]) * u1, Bb = was[k + 3 + a] + (now[k + 3 + a] - was[k + 3 + a]) * u1; caps[o + a] = A; caps[o + 3 + a] = Bb - A; caps[o + 9 + a] = ((now[k + a] - was[k + a]) + (now[k + 3 + a] - was[k + 3 + a])) * .5 * (u1 - u0); } const l = caps[o + 3] ** 2 + caps[o + 4] ** 2 + caps[o + 5] ** 2; caps[o + 6] = l > 1e-9 ? 1 / l : 0; caps[o + 7] = rad[c][0]; caps[o + 8] = rad[c][1]; caps[o + 13] = rad[c][2]; } for (const p of this.sheets) { p.clock += H; p.step(u1, caps, nc, wx, wz, carry); } const s = this.rig.scale; for (let k = 0; k < 2; k++) for (const [A, i, B2, j, l] of this.sewn) { const a = A.p, b = B2.p, x = b[j] - a[i], y = b[j + 1] - a[i + 1], z = b[j + 2] - a[i + 2], d = Math.sqrt(x * x + y * y + z * z), L = l * s; if (d <= L) continue; const e = Math.min(.5 * (d - L) / d, .03 / d), v = e * .25 / H; a[i] += x * e; a[i + 1] += y * e; a[i + 2] += z * e; b[j] -= x * e; b[j + 1] -= y * e; b[j + 2] -= z * e; A.v[i] += x * v; A.v[i + 1] += y * v; A.v[i + 2] += z * v; B2.v[j] -= x * v; B2.v[j + 1] -= y * v; B2.v[j + 2] -= z * v; } }
  update(dt, wind) {
    if (dt <= 0) return; const root = this.rig.p[0]; if (!this.last || root.distanceTo(this.last) > .9 + this.pend * 12) { this.pend = 0; return this.settle(); }
    if (CLOTH.skip) { this.pend += dt; return; } dt += this.pend; this.pend = 0; if (!this.body.group.visible) return;
    this.was.set(this.now); this.nc = this.body0(this.now); for (const p of this.sheets) { p.pa.set(p.pb); p.seat(p.pb, this.body); }
    this.acc += dt; let n = Math.floor(this.acc / H + 1e-4); this.acc -= n * H; if (n > 9) n = 9;
    const carry = tm2.clone().subVectors(root, this.last).multiplyScalar(.45 / Math.max(1, n)); carry.y *= .7; if (n) this.last.copy(root);
    if (!n) { // slow motion: nothing to solve yet, so remember where the last solved step was
      for (const p of this.sheets) p.pa.set(p.pa); this.hold = true; }
    for (let i = 0; i < n; i++) this.run(i / n, (i + 1) / n, wind * .9, wind * .25, carry);
    for (const p of this.sheets) if (p.bad) { p.bad = false; p.reset(); }
    this.write(Math.max(0, this.acc));
  }
  write(ahead) { const P = this.arr.position, N = this.arr.normal; for (const s of this.sheets) s.write(P, N, s.at, ahead); this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true; }
  hit(at, dir, pow = 1) { for (const s of this.sheets) s.hit(at, dir, 2.1 * pow, .34); }
}
