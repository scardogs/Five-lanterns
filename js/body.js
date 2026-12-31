// Sculpts each stick fighter from distance functions, then binds the mesh to the skeleton.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { meshing, smin, smax, cone, ell, ball } from './mesher.js';
import { noise, smooth, lerp } from './shared.js';
import { SHO, HIP, UA, FA, ANK, B } from './rig.js';
import { tailor } from './wear.js';
import { stickMat, clothMat, dentShadow, STAINS, DENTS } from './materials.js';

const A = Math.SQRT1_2, SX = SHO[0].x, SY = SHO[0].y, HX = HIP[0].x, W = UA + FA;
const armS = (ax, y) => (ax - SX) * A + (SY - y) * A;
const arm = (ax, y, z, s0, s1, r0, r1) => cone(ax, y, z, SX + A * s0, SY - A * s0, -.01, SX + A * s1, SY - A * s1, -.01, r0, r1);
/** Bone weights for a point of the rest pose. The array is used again for the next point. */
const WG = new Float32Array(B.count);
function weights(x, y, z, leg = -1) {
  const w = WG.fill(0), r = x < 0 ? 1 : 0, ax = Math.abs(x), s = armS(ax, y), a = y > .8 ? smooth(-.035, .035, cone(ax, y, z, 0, .97, 0, 0, 1.60, 0, 0, 0) - arm(ax, y, z, 0, .7, 0, 0)) : 0;
  if (a > 0) { const o = 5 + r * 5, c0 = smooth(-.05, .01, s), c1 = smooth(.01, .08, s), e0 = smooth(UA - .07, UA, s), e1 = smooth(UA, UA + .07, s), h = smooth(W - .02, W + .02, s); w[2] += a * (1 - c0); w[o] += a * c0 * (1 - c1); w[o + 1] += a * c1 * (1 - e0); w[o + 2] += a * e0 * (1 - e1); w[o + 3] += a * e1 * (1 - h); w[o + 4] += a * h; }
  const b = 1 - a, l = smooth(.98, .92, y), t = b * (1 - l), a0 = smooth(1.0, 1.14, y), a1 = smooth(1.14, 1.30, y), a2 = smooth(1.46, 1.52, y), a3 = smooth(1.52, 1.57, y);
  w[0] += t * (1 - a0); w[1] += t * a0 * (1 - a1); w[2] += t * a1 * (1 - a2); w[3] += t * a2 * (1 - a3); w[4] += t * a3;
  if (l > 0) { const L = leg >= 0 ? (y > .86 ? lerp(1 - leg, smooth(-.05, .05, x), smooth(.86, .98, y)) : 1 - leg) : y > .80 ? smooth(-.025, .025, x) : r ? 0 : 1, h1 = smooth(.93, .83, y), k0 = smooth(.58, .515, y), k1 = smooth(.505, .44, y), f = smooth(.125, .075, y); for (const i of [0, 1]) { const u = b * l * (i ? 1 - L : L), o = 15 + i * 5; w[o] += u * (1 - h1); w[o + 1] += u * h1 * (1 - k0); w[o + 2] += u * k0 * (1 - k1); w[o + 3] += u * k1 * (1 - f); w[o + 4] += u * f; } }
  return w;
}
/** Drops triangles that lie under another layer, so nothing can poke through when the body bends */
function* hide(m, cover, eps = -.004) { const n = m.pos.length / 3, c = new Uint8Array(n); for (let i = 0; i < n; i++) { if (!(i & 1023)) yield; c[i] = cover(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]) < eps ? 1 : 0; } const I = []; for (let t = 0; t < m.idx.length; t += 3) if (!(c[m.idx[t]] && c[m.idx[t + 1]] && c[m.idx[t + 2]])) I.push(m.idx[t], m.idx[t + 1], m.idx[t + 2]); const map = new Int32Array(n).fill(-1), pos = [], nor = []; let k = 0; const idx = I.map(i => { if (map[i] < 0) { map[i] = k++; pos.push(m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]); nor.push(m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2]); } return map[i]; }); return { pos, nor, idx }; }
const flip = m => ({ pos: m.pos.map((v, i) => i % 3 ? v : -v), nor: m.nor.map((v, i) => i % 3 ? v : -v), idx: m.idx.slice() });
const plain = (color, k) => (x, y, z, o) => { o.c = typeof color === 'function' ? color(x, y, z) : color; o.t = o.m = o.c; o.e = 4; o.p = 0; o.s = .3; o.k = k; o.u = x; o.v = y; };
function* toGeo(m, color, bone = -1, kind = 0, at2 = null, leg = -1) {
  const n = m.pos.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), co = new Float32Array(n * 3), P = new Float32Array(m.pos), N = m.nor, I = m.idx;
  for (let i = 0; i < n; i++) { if (!(i & 1023)) yield; const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; if (!at2) co.set(color, i * 3); if (bone >= 0) { si[i * 4] = bone; sw[i * 4] = 1; continue; } const w = weights(x, y, z, leg); let t = 0; for (let j = 0; j < 4; j++) { let k = -1, m = .002; for (let q = 0; q < B.count; q++) if (w[q] > m) { m = w[q]; k = q; } if (k < 0) break; si[i * 4 + j] = k; sw[i * 4 + j] = m; t += m; w[k] = 0; } for (let j = 0; j < 4; j++) sw[i * 4 + j] /= t; }
  // keep every triangle facing outwards
  for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, d = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2]; if ((uy * vz - uz * vy) * (N[a] + N[b] + N[d]) + (uz * vx - ux * vz) * (N[a + 1] + N[b + 1] + N[d + 1]) + (ux * vy - uy * vx) * (N[a + 2] + N[b + 2] + N[d + 2]) < 0) { const q = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = q; } }
  const g = new THREE.BufferGeometry(), at = (k, a, s) => g.setAttribute(k, new THREE.BufferAttribute(a, s)); at('position', P, 3); at('normal', new Float32Array(N), 3); at('color', co, 3); at('rp', P.slice(), 3); if (at2) { const c2 = new Float32Array(n * 3), c3 = new Float32Array(n * 3), wk = new Float32Array(n * 4), uv = new Float32Array(n * 2), out = {}; for (let i = 0; i < n; i++) { if (!(i & 1023)) yield; at2(P[i * 3], P[i * 3 + 1], P[i * 3 + 2], out, N[i * 3], N[i * 3 + 1], N[i * 3 + 2]); co.set(out.c, i * 3); c2.set(out.t, i * 3); c3.set(out.m, i * 3); wk[i * 4] = Math.min(out.e, 4); wk[i * 4 + 1] = out.p; wk[i * 4 + 2] = out.s; wk[i * 4 + 3] = out.k; uv[i * 2] = out.u; uv[i * 2 + 1] = out.v; } at('c2', c2, 3); at('c3', c3, 3); at('wk', wk, 4); at('guv', uv, 2); } at('skinIndex', si, 4); at('skinWeight', sw, 4); g.setIndex(I); return g;
}
const stick = o => { const g = o.girth || 1, H = o.fist || 1; return (x, y, z) => {
  const ax = Math.abs(x); let d = cone(ax, y, z, 0, .95, 0, 0, 1.36, -.008, .040 * g, .050 * g); d = smin(d, cone(ax, y, z, 0, 1.36, -.008, 0, 1.60, -.004, .050 * g, .032 * g), .03);
  if (o.belly) d = smin(d, ell(ax, y, z, 0, 1.12, .03, .10, .15, .115), .08);
  d = smin(d, cone(ax, y, z, 0, 1.445, -.008, SX, SY, -.01, .044 * g, .042 * g), .05); d = smin(d, cone(ax, y, z, 0, .955, 0, HX, .93, 0, .040 * g, .036 * g), .04);
  let a = arm(ax, y, z, 0, UA, .040 * g, .033 * g); a = smin(a, arm(ax, y, z, UA, W, .034 * g, .027 * g), .02); a = smin(a, arm(ax, y, z, W + .038, W + .055, .046 * H, .043 * H), .028); d = smin(d, a, .03);
  let l = cone(ax, y, z, HX, .93, 0, .068, .51, .012, .040 * g, .038 * g); l = smin(l, cone(ax, y, z, .068, .51, .012, .072, ANK, -.015, .039 * g, .031 * g), .02); l = smin(l, smax(cone(ax, y, z, .072, .034, -.030, .074, .028, .125, .040 * g, .031 * g), .001 - y, .012), .035); d = smin(d, l, .035);
  return smin(d, ell(ax, y, z, 0, 1.668, 0, .122, .132, .126), .022);
}; };

/** Builds one fighter: body, sash and whatever marks them out (hat, bun, beads). */
export function buildBody(o, rig) {
  const g = o.girth || 1, S = o.skin, sash = o.sash, stains = Array.from({ length: STAINS }, () => new THREE.Vector4(0, 0, 0, 0)); let next = 0;
  const V4 = n => Array.from({ length: n }, () => new THREE.Vector4(0, 0, 0, 0)), dents = { p: V4(DENTS), d: V4(DENTS), r: V4(DENTS), head: new THREE.Vector4(0, 0, 1, 0), body: new THREE.Vector4(), limb: V4(4), on: { value: 0 } }, shade = dentShadow(dents);
  const look = { dye: { value: new THREE.Vector4(0, 0, 0, 0) }, dyeT: { value: new THREE.Vector3() }, pat: { value: 0 }, skin: { value: new THREE.Vector3(...S) } };
  const T = tailor(o);
  /** Sculpts the body and clothes a piece at a time. k: how much coarser than full detail (1). Thin things keep more of theirs. */
  function* sculpt(k) {
  const sk = [], cl = [], T = tailor(o, k > 1), kT = Math.min(k, 1.35), layers = T.parts, under = layers.filter(p => !p.bone), cover = from => (x, y, z) => { let d = 1; for (let i = from; i < under.length; i++) { const v = under[i].solid(x, y, z); if (v < d) { d = v; if (d < -.02) break; } } return d; };
  sk.push(yield* toGeo(yield* hide(yield* meshing(stick(o), [-.62, -.01, -.17], [.62, 1.83, .20], .0095 * Math.min(k, 1.7)), cover(0), -.010), S));
  for (const p of layers) { let m = yield* meshing(p.f, p.lo, p.hi, p.h * (p.solid(0, 9, 0) === 1 ? kT : k)); const i = under.indexOf(p); if (i >= 0 && i < under.length - 1) m = yield* hide(m, cover(i + 1), -.009); cl.push(yield* toGeo(m, 0, p.bone ?? -1, 0, p.at, p.leg ? 0 : -1)); if (p.mirror) cl.push(yield* toGeo(flip(m), 0, p.bone ?? -1, 0, (x, y, z, o2) => p.at(-x, y, z, o2), p.leg ? 1 : -1)); }
  const head = function* (f, lo, hi, c, q = 0, h = .0065) { cl.push(yield* toGeo(yield* meshing(f, lo, hi, h * kT), 0, B.head, 0, plain(c, q))); }, hc = o.hairCol || [.015, .013, .012];
  if (o.band) yield* head((x, y, z) => { const d = smax(ell(x, y, z, 0, 1.668, 0, .130, .140, .134), Math.abs(y - 1.70 - z * .10) - .022, .008); return smin(smax(d, -ell(x, y, z, 0, 1.668, 0, .118, .128, .122), .004), ell(x, y, z, 0, 1.695, -.134, .024, .020, .016), .008); }, [-.15, 1.64, -.17], [.15, 1.76, .15], o.sash);
  if (o.hat) yield* head((x, y, z) => { const r = Math.hypot(x, z), d = Math.abs(y - (1.868 - r * .52 + .0035 * Math.sin(r * 260) + .003 * Math.sin(Math.atan2(x, z) * 26))) * .88 - .0065; return smax(d, r - .30, .01); }, [-.33, 1.68, -.33], [.33, 1.90, .33], [.30, .20, .085], 1, .0085);
  if (o.knot) yield* head((x, y, z) => smin(ell(x, y, z, 0, 1.838, -.035, .040, .036, .040), ell(x, y, z, 0, 1.80, -.02, .062, .016, .062), .014) + .004 * (noise(Math.atan2(x, z + .03) * 9, y * 14, 2) - .5), [-.08, 1.77, -.10], [.08, 1.89, .06], hc, 1);
  if (o.buns) yield* head((x, y, z) => smin(ell(x, y, z, 0, 1.775, -.105, .056, .054, .052), ell(x, y, z, 0, 1.745, -.075, .075, .05, .06), .012) + .004 * (noise(x * 60, y * 90, z * 60) - .5), [-.1, 1.66, -.18], [.1, 1.85, .0], hc, 1);
  if (o.beads) { const p = Array.from({ length: 26 }, (_, i) => { const a = i / 26 * Math.PI * 2, c = Math.cos(a), y = 1.485 - .150 * Math.max(0, c) + .004 * Math.abs(Math.sin(a)), rr = T.ring(a, y, .026) + (y > 1.40 ? .004 : 0); return [Math.sin(a) * Math.min(rr, .13), y, c * Math.min(rr, .19)]; }); cl.push(yield* toGeo(yield* meshing((x, y, z) => { let d = 1; for (const q of p) d = Math.min(d, ball(x, y, z, ...q, .0175)); return d; }, [-.17, 1.30, -.17], [.17, 1.53, .23], .0058 * kT), 0, B.chest, 0, plain([.20, .09, .02], 1))); }
  if (o.scarf) cl.push(yield* toGeo(yield* meshing((x, y, z) => { const r = Math.hypot(x, z * 1.05) - .072 * g ** .5, q = y - 1.522 + z * .12; return Math.hypot(Math.max(0, r), Math.max(0, Math.abs(q) - .014)) - .017 + .004 * Math.sin(y * 170 + noise(x * 14, y * 6, z * 14) * 8); }, [-.13, 1.46, -.13], [.13, 1.59, .13], .0065 * kT), 0, B.neck, 0, (x, y, z, o2) => { plain(sash, 0)(x, y, z, o2); o2.s = .7; o2.u = Math.atan2(x, z) * .07; })); yield;
  const gs = [sk[0], cl.length > 1 ? mergeGeometries(cl) : cl[0]]; for (const g of gs) { g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 3); } made[k] = gs; }
  const made = {}; let job = null, jobK = 0;
  const skinM = stickMat(stains, dents), wearM = clothMat(look, THREE.FrontSide, dents, stains), hangM = clothMat(look, THREE.DoubleSide, null, stains);
  const group = new THREE.Group(), I = new THREE.Matrix4(), skinned = [], add = mat => { const m = new THREE.SkinnedMesh(new THREE.BufferGeometry(), mat); m.bind(rig.skeleton, I); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.customDepthMaterial = shade; group.add(m); skinned.push(m); };
  add(skinM); add(wearM);
  const wear = k => { const g = made[k]; skinned.forEach((m, i) => { if (m.geometry !== g[i]) m.geometry = g[i]; }); };
  /** Work on detail k for up to ms milliseconds. True when it is ready, and then it is worn. */
  const grow = (k, ms = 1e9) => { if (!made[k]) { if (!job || jobK !== k) { job = sculpt(k); jobK = k; } const t0 = performance.now(); while (!job.next().done) if (performance.now() - t0 > ms) return false; job = null; } wear(k); return true; };
  /** Give back the memory of details no longer worn */
  const trim = k => { for (const q in made) if (+q !== k && made[k]) { made[q].forEach(g => g.dispose()); delete made[q]; } };
  const D = makeDamage(dents, T);
  return { group, skinned, grow, trim, made, stains, dents, tailor: T, hangM, look, ...D,
    /** Dress an enemy in the colours of their level */
    dye(level) { const d = DYES[level]; if (!d) { look.dye.value.w = 0; look.pat.value = 0; return; } look.dye.value.set(...d.c, d.a ?? .88); look.dyeT.value.set(...d.t); look.pat.value = d.p; },
    settle(dt) { D.settle(dt); for (const m of [wearM, hangM]) { m.emissive.copy(skinM.emissive); m.emissiveIntensity = skinM.emissiveIntensity * .55; } look.skin.value.set(S[0] * skinM.color.r, S[1] * skinM.color.g, S[2] * skinM.color.b); },
    /** Paint blood at a point of the rest pose */
    stain(p, r) { stains[next].set(p.x, p.y, p.z, r); next = (next + 1) % STAINS; }, wash(dt) { for (const s of stains) if (s.w > 0) s.w = Math.max(0, s.w - dt * .0011); }, clean() { for (const s of stains) s.w = 0; D.heal(); } };
}
/* The colours each level gives its people: cloth, trim, pattern */
const DYES = [null, { c: [.055, .20, .065], t: [.60, .55, .30], p: 5 }, { c: [.12, .14, .175], t: [.55, .58, .62], p: 3 }, { c: [.42, .055, .20], t: [.72, .55, .58], p: 6 }, { c: [.035, .10, .36], t: [.55, .66, .84], p: 2 }, { c: [.115, .100, .095], t: [.72, .15, .03], p: 8 }, { c: [.44, .40, .30], t: [.14, .21, .17], p: 3 }, { c: [.018, .26, .14], t: [.72, .48, .13], p: 1 }, { c: [.040, .032, .060], t: [.34, .11, .60], p: 7 }, { c: [.36, .014, .012], t: [.78, .48, .10], p: 1 }];

/** Everything a blow does to a body's shape, and how it springs, wobbles and settles. x is where it is, set is what stays. */
function makeDamage(dents, T) {
  const N = DENTS, sp = Array.from({ length: N }, () => ({ set: 0, x: 0, v: 0, age: 9, rip: 0 })), mk = () => ({ x: [0, 0, 0], v: [0, 0, 0], set: [0, 0, 0] }), bow = mk(), limb = [mk(), mk(), mk(), mk()], head = { x: 0, v: 0, set: 0, d: [0, 0, 1] }; let hold = 0;
  const bend = (b, dir, kick, stay, max) => { const d = [dir.x, dir.y, dir.z]; for (let i = 0; i < 3; i++) { b.x[i] += d[i] * kick; b.set[i] += d[i] * stay; } let l = Math.hypot(...b.set); if (l > max) b.set = b.set.map(v => v * max / l); l = Math.hypot(...b.x); const top = .19; if (l > top) b.x = b.x.map(v => v * top / l); };
  const spring = (b, k, c, h) => { for (let i = 0; i < 3; i++) { b.v[i] += ((b.set[i] - b.x[i]) * k - b.v[i] * c) * h; b.x[i] += b.v[i] * h; } };
  const push = () => { let on = 0; for (let i = 0; i < N; i++) { const s = sp[i]; dents.d[i].w = Math.max(-.03, Math.min(.15, s.x)); dents.r[i].x = s.rip * Math.exp(-s.age * 5.5); dents.r[i].y = s.age; if (Math.abs(s.x) + s.set > 1e-4 || dents.r[i].x > 1e-4) on = 1; } dents.body.set(...bow.x, 0); limb.forEach((b, i) => dents.limb[i].set(...b.x, 0)); dents.head.set(...head.d, Math.max(-.16, Math.min(.58, head.x))); if (Math.hypot(...bow.x) + limb.reduce((a, b) => a + Math.hypot(...b.x), 0) + Math.abs(head.x) > 1e-4) on = 1; dents.on.value = on; };
  const D = {
    /** Bend the body at a point of the rest pose. It gives far more at first, ripples, and settles into what stays. */
    dent(p, dir, r, depth, max, peak = depth * 2.4) {
      let i = dents.p.findIndex((q, k) => sp[k].set > 0 && Math.abs(q.w - r) < r * .5 && Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < r * .55 && dents.d[k].x * dir.x + dents.d[k].y * dir.y + dents.d[k].z * dir.z > .2); if (i < 0) { i = sp.findIndex(s => !s.set); if (i < 0) i = sp.reduce((a, s, k) => s.set < sp[a].set ? k : a, 0); sp[i].set = sp[i].x = sp[i].v = 0; dents.p[i].set(p.x, p.y, p.z, r); dents.d[i].set(dir.x, dir.y, dir.z, 0); }
      const d = dents.d[i], s = sp[i], a = .45, X = d.x + (dir.x - d.x) * a, Y = d.y + (dir.y - d.y) * a, Z = d.z + (dir.z - d.z) * a, l = Math.hypot(X, Y, Z) || 1; d.set(X / l, Y / l, Z / l, d.w); s.set = Math.min(max, s.set + depth); s.x = Math.min(.15, Math.max(s.x, s.set) + peak * .6); s.v = 0; s.age = 0; hold = .05; s.rip = Math.min(.022, peak * .30); push(); },
    /** The head flattens along the blow */
    squash(dir, amt, stay) { const k = Math.min(1, head.set / .12) * .5, d = [0, 1, 2].map(i => head.d[i] * k * Math.sign(head.d[0] * dir.x + head.d[1] * dir.y + head.d[2] * dir.z || 1) + dir.getComponent(i)), l = Math.hypot(...d) || 1; head.d = d.map(v => v / l); head.x = Math.min(.56, head.x + amt); head.v = 0; head.set = Math.min(.24, head.set + stay); push(); },
    /** The trunk folds round the blow, or a limb buckles: 0 left arm, 1 right arm, 2 left leg, 3 right leg */
    buckle(dir, amt, stay) { bend(bow, dir, amt, stay, .090); push(); }, snap(i, dir, amt, stay) { bend(limb[i], dir, amt, stay, .075); push(); },
    settle(dt) { const free = Math.max(0, dt - hold); hold = Math.max(0, hold - dt); for (const s of sp) s.age = Math.min(9, s.age + dt); dt = free; const n = Math.min(12, Math.max(1, Math.ceil(dt / .009))), h = Math.min(dt, .1) / n; for (let k = 0; k < n; k++) { for (const s of sp) { if (!s.set && Math.abs(s.x) + Math.abs(s.v) < 1e-4) { s.x = s.v = 0; continue; } s.v += ((s.set - s.x) * 330 - s.v * 12) * h; s.x += s.v * h; } spring(bow, 150, 8.5, h); for (const b of limb) spring(b, 190, 9, h); head.v += ((head.set - head.x) * 230 - head.v * 9) * h; head.x += head.v * h; } push(); },
    /** Healing straightens the body: k = 1 is good as new */
    mend(k) { for (const s of sp) { s.set *= 1 - k; if (s.set < .002) s.set = 0; } for (const b of [bow, ...limb]) b.set = b.set.map(v => v * (1 - k)); head.set *= 1 - k; },
    heal() { for (const s of sp) { s.set = s.x = s.v = s.rip = 0; s.age = 9; } for (const b of [bow, ...limb]) for (const q of ['x', 'v', 'set']) b[q] = [0, 0, 0]; head.x = head.v = head.set = 0; push(); },
    /** The same bending worked out here, for the places where loose cloth is sewn on */
    shift(p, out) { let x = 0, y = 0, z = 0; if (dents.on.value) { for (let i = 0; i < N; i++) { const d = dents.d[i], q = dents.p[i]; if (Math.abs(d.w) < 1e-4) continue; const X = p.x - q.x, Y = p.y - q.y, Z = p.z - q.z, s = (X * X + Y * Y + Z * Z) / (q.w * q.w); if (s > 12) continue; const w = Math.exp(-s * 1.5) * d.w, c = X * d.x + Y * d.y + Z * d.z, k = w * .55 / q.w; x += d.x * w + (X - d.x * c) * k; y += d.y * w + (Y - d.y * c) * k; z += d.z * w + (Z - d.z * c) * k; } const m = 1 / (1 + Math.hypot(x, y, z) * 1.6); x *= m; y *= m; z *= m; const ax = Math.abs(p.x), u = Math.max(0, Math.min(1, (p.y - .96) / .52)), f = Math.max(0, Math.sin(Math.PI * u)) ** 1.5 * (1 - smooth(.12, .24, ax)); x += bow.x[0] * f; y += bow.x[1] * f; z += bow.x[2] * f; } out.x = p.x + x; out.y = p.y + y; out.z = p.z + z; return out; } };
  return D;
}
