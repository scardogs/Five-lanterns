// Sculpts each stick fighter from distance functions, then binds the mesh to the skeleton.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mesh, smin, smax, cone, ell, ball } from './mesher.js';
import { noise, smooth } from './shared.js';
import { SHO, HIP, UA, FA, ANK, B } from './rig.js';
import { stickMat, clothMat, dentShadow, STAINS, DENTS } from './materials.js';

const A = Math.SQRT1_2, SX = SHO[0].x, SY = SHO[0].y, HX = HIP[0].x, W = UA + FA;
const armS = (ax, y) => (ax - SX) * A + (SY - y) * A;
const arm = (ax, y, z, s0, s1, r0, r1) => cone(ax, y, z, SX + A * s0, SY - A * s0, -.01, SX + A * s1, SY - A * s1, -.01, r0, r1);
/** Bone weights for a point of the rest pose */
function weights(x, y, z) {
  const w = new Float32Array(B.count), r = x < 0 ? 1 : 0, ax = Math.abs(x), s = armS(ax, y), a = y > .8 ? smooth(-.035, .035, cone(ax, y, z, 0, .97, 0, 0, 1.60, 0, 0, 0) - arm(ax, y, z, 0, .7, 0, 0)) : 0;
  if (a > 0) { const o = 5 + r * 5, c0 = smooth(-.05, .01, s), c1 = smooth(.01, .08, s), e0 = smooth(UA - .07, UA, s), e1 = smooth(UA, UA + .07, s), h = smooth(W - .02, W + .02, s); w[2] += a * (1 - c0); w[o] += a * c0 * (1 - c1); w[o + 1] += a * c1 * (1 - e0); w[o + 2] += a * e0 * (1 - e1); w[o + 3] += a * e1 * (1 - h); w[o + 4] += a * h; }
  const b = 1 - a, l = smooth(.98, .92, y), t = b * (1 - l), a0 = smooth(1.0, 1.14, y), a1 = smooth(1.14, 1.30, y), a2 = smooth(1.46, 1.52, y), a3 = smooth(1.52, 1.57, y);
  w[0] += t * (1 - a0); w[1] += t * a0 * (1 - a1); w[2] += t * a1 * (1 - a2); w[3] += t * a2 * (1 - a3); w[4] += t * a3;
  if (l > 0) { const L = y > .80 ? smooth(-.025, .025, x) : r ? 0 : 1, h1 = smooth(.93, .83, y), k0 = smooth(.58, .515, y), k1 = smooth(.505, .44, y), f = smooth(.125, .075, y); for (const i of [0, 1]) { const u = b * l * (i ? 1 - L : L), o = 15 + i * 5; w[o] += u * (1 - h1); w[o + 1] += u * h1 * (1 - k0); w[o + 2] += u * k0 * (1 - k1); w[o + 3] += u * k1 * (1 - f); w[o + 4] += u * f; } }
  return w;
}
function toGeo(m, color, bone = -1, kind = 0) {
  const n = m.pos.length / 3, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4), co = new Float32Array(n * 3), P = new Float32Array(m.pos), N = m.nor, I = m.idx;
  for (let i = 0; i < n; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; co.set(typeof color === 'function' ? color(x, y, z) : color, i * 3); if (bone >= 0) { si[i * 4] = bone; sw[i * 4] = 1; continue; } const w = weights(x, y, z), o = [...w.keys()].filter(k => w[k] > .002).sort((a, b) => w[b] - w[a]).slice(0, 4); let t = 0; for (const k of o) t += w[k]; o.forEach((k, j) => { si[i * 4 + j] = k; sw[i * 4 + j] = w[k] / t; }); }
  // keep every triangle facing outwards
  for (let t = 0; t < I.length; t += 3) { const [a, b, d] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[d] - P[a], vy = P[d + 1] - P[a + 1], vz = P[d + 2] - P[a + 2]; if ((uy * vz - uz * vy) * (N[a] + N[b] + N[d]) + (uz * vx - ux * vz) * (N[a + 1] + N[b + 1] + N[d + 1]) + (ux * vy - uy * vx) * (N[a + 2] + N[b + 2] + N[d + 2]) < 0) { const q = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = q; } }
  const g = new THREE.BufferGeometry(), at = (k, a, s) => g.setAttribute(k, new THREE.BufferAttribute(a, s)); at('position', P, 3); at('normal', new Float32Array(N), 3); at('color', co, 3); at('rp', P.slice(), 3); at('kind', new Float32Array(n).fill(kind), 1); at('skinIndex', si, 4); at('skinWeight', sw, 4); g.setIndex(I); return g;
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
  const sk = [], cl = [], g = o.girth || 1, S = o.skin, sash = o.sash, stains = Array.from({ length: STAINS }, () => new THREE.Vector4(0, 0, 0, 0)); let next = 0;
  const V4 = () => Array.from({ length: DENTS }, () => new THREE.Vector4(0, 0, 0, 0)), dents = { p: V4(), d: V4() }, sp = Array.from({ length: DENTS }, () => ({ set: 0, x: 0, v: 0 })), shade = dentShadow(dents);
  sk.push(toGeo(mesh(stick(o), [-.62, -.01, -.17], [.62, 1.83, .20], .0095), S));
  const belly = o.belly ? .075 : 0, by = o.belly ? 1.0 : 1.03;
  cl.push(toGeo(mesh((x, y, z) => { const r = Math.hypot(x, z - belly * .4) - (.056 * g + belly * .55), d = smax(r, Math.abs(y - by) - .034, .014) + .0035 * Math.sin(y * 210 + noise(x * 16, y * 6, z * 16) * 7); return smin(d, ell(x, y, z, .046, by, .058 * g + belly, .022, .024, .016), .006); }, [-.17, .95, -.15], [.17, 1.09, .19], .0062), sash));
  for (const s of [1, -1]) cl.push(toGeo(mesh((x, y, z) => { const t = armS(x * s, y); return smax(arm(x * s, y, z, W - .12, W + .005, .040 * g, .034 * g), Math.max(W - .115 - t, t - W), .006) - .0022 * Math.abs(Math.sin((t * 50 + Math.atan2(z + .01, x * s - SX - SY + y) * .16) * Math.PI)); }, s > 0 ? [.36, .99, -.07] : [-.60, .99, -.07], s > 0 ? [.60, 1.20, .06] : [-.36, 1.20, .06], .0058), o.wrap || sash));
  const head = (f, lo, hi, c, k = 0, h = .0065) => cl.push(toGeo(mesh(f, lo, hi, h), c, B.head, k)), hc = o.hairCol || [.015, .013, .012];
  if (o.band) head((x, y, z) => { const d = smax(ell(x, y, z, 0, 1.668, 0, .130, .140, .134), Math.abs(y - 1.70 - z * .10) - .022, .008); return smin(smax(d, -ell(x, y, z, 0, 1.668, 0, .118, .128, .122), .004), ell(x, y, z, 0, 1.695, -.134, .024, .020, .016), .008); }, [-.15, 1.64, -.17], [.15, 1.76, .15], sash);
  if (o.hat) head((x, y, z) => { const r = Math.hypot(x, z), d = Math.abs(y - (1.868 - r * .52 + .0035 * Math.sin(r * 260) + .003 * Math.sin(Math.atan2(x, z) * 26))) * .88 - .0065; return smax(d, r - .30, .01); }, [-.33, 1.68, -.33], [.33, 1.90, .33], [.30, .20, .085], 0, .0085);
  if (o.knot) head((x, y, z) => smin(ell(x, y, z, 0, 1.838, -.035, .040, .036, .040), ell(x, y, z, 0, 1.80, -.02, .062, .016, .062), .014) + .004 * (noise(Math.atan2(x, z + .03) * 9, y * 14, 2) - .5), [-.08, 1.77, -.10], [.08, 1.89, .06], hc, .4);
  if (o.buns) head((x, y, z) => smin(ell(x, y, z, 0, 1.775, -.105, .056, .054, .052), ell(x, y, z, 0, 1.745, -.075, .075, .05, .06), .012) + .004 * (noise(x * 60, y * 90, z * 60) - .5), [-.1, 1.66, -.18], [.1, 1.85, .0], hc, .4);
  if (o.beads) { const p = Array.from({ length: 20 }, (_, i) => { const a = i / 20 * Math.PI * 2, c = Math.cos(a); return [Math.sin(a) * .098, 1.475 - .09 * Math.max(0, c) + .015 * Math.abs(Math.sin(a)), c * .10]; }); cl.push(toGeo(mesh((x, y, z) => { let d = 1; for (const q of p) d = Math.min(d, ball(x, y, z, ...q, .0175)); return d; }, [-.13, 1.34, -.14], [.13, 1.53, .14], .0058), [.20, .09, .02], B.chest, 1)); }
  if (o.scarf) cl.push(toGeo(mesh((x, y, z) => { const r = Math.hypot(x, z * 1.05) - .058, q = y - 1.505 + z * .12; return Math.hypot(Math.max(0, r), Math.max(0, Math.abs(q) - .014)) - .017 + .004 * Math.sin(y * 170 + noise(x * 14, y * 6, z * 14) * 8); }, [-.12, 1.44, -.12], [.12, 1.57, .12], .0065), sash, B.neck));
  const group = new THREE.Group(), I = new THREE.Matrix4(), skinned = [], add = (gs, mat) => { const m = new THREE.SkinnedMesh(gs.length > 1 ? mergeGeometries(gs) : gs[0], mat); m.bind(rig.skeleton, I); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.customDepthMaterial = shade; group.add(m); skinned.push(m); };
  add(sk, stickMat(stains, dents)); add(cl, clothMat(THREE.FrontSide, dents));
  return { group, skinned, stains, dents,
    /** Bend the body at a point of the rest pose. The flesh gives far more at first, wobbles, and settles into what stays. */
    dent(p, dir, r, depth, max) {
      let i = dents.p.findIndex((q, k) => sp[k].set > 0 && Math.abs(q.w - r) < r * .5 && Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < r * .55 && dents.d[k].x * dir.x + dents.d[k].y * dir.y + dents.d[k].z * dir.z > .2); if (i < 0) { i = sp.findIndex(s => !s.set); if (i < 0) i = sp.reduce((a, s, k) => s.set < sp[a].set ? k : a, 0); sp[i].set = sp[i].x = 0; dents.p[i].set(p.x, p.y, p.z, r); dents.d[i].set(dir.x, dir.y, dir.z, 0); }
      const d = dents.d[i], s = sp[i], a = .45, l = Math.hypot(d.x + (dir.x - d.x) * a, d.y + (dir.y - d.y) * a, d.z + (dir.z - d.z) * a) || 1; d.set((d.x + (dir.x - d.x) * a) / l, (d.y + (dir.y - d.y) * a) / l, (d.z + (dir.z - d.z) * a) / l, d.w); s.set = Math.min(max, s.set + depth); s.v += Math.min(3.2, depth * 85); },
    settle(dt) { for (let i = 0; i < DENTS; i++) { const s = sp[i]; if (!s.set && Math.abs(s.x) < 1e-4) { dents.d[i].w = 0; continue; } const n = Math.ceil(dt / .009); for (let k = 0; k < n; k++) { s.v += ((s.set - s.x) * 900 - s.v * 17) * dt / n; s.x += s.v * dt / n; } dents.d[i].w = Math.max(-.02, Math.min(.095, s.x)); } },
    /** Healing straightens the body: k = 1 is good as new */
    mend(k) { for (const s of sp) { s.set *= 1 - k; if (s.set < .002) s.set = 0; } },
    /** Paint blood at a point of the rest pose */
    stain(p, r) { stains[next].set(p.x, p.y, p.z, r); next = (next + 1) % STAINS; }, wash(dt) { for (const s of stains) if (s.w > 0) s.w = Math.max(0, s.w - dt * .0011); }, clean() { for (const s of stains) s.w = 0; for (let i = 0; i < DENTS; i++) { sp[i].set = sp[i].x = sp[i].v = 0; dents.d[i].w = 0; } } };
}
