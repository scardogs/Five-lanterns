// The boss finish, seen again: the last seconds of a boss fight are recorded as they happen and played back from new angles.
// What is recorded is the finished picture (bones, cloth points, dents, blades), not the moves, so it looks exactly as it did.
// While it plays, the fight itself stands still. Nothing about it is changed, and everything borrowed is handed back.
import * as THREE from 'three';
import { U, clamp, lerp, smooth, damp } from './shared.js';
import { B } from './rig.js';
import { MOVES } from './moves.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), N = B.count, ONE = V(1, 1, 1), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), v3 = V(), s3 = V(), KEEP = 460, STEP = 1 / 92, SHOTS = 5, GAP = .8;
const HUSH = new Set(['gong', 'thunder', 'heart', 'low', 'light', 'winded', 'slow']), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

/** One fighter's looks, flattened into numbers and put back again */
class Cast {
  constructor(f) {
    this.f = f; const d = f.body.dents; this.vec = [...d.p, ...d.d, ...d.r, d.head, d.body, ...d.limb]; this.nd = d.p.length; this.sheets = f.outfit.sheets; let o = N * 7; this.oA = o; o += 32 + 16 + 2 + 4; this.oV = o; o += this.vec.length * 4 + 1; this.oS = o; o += f.body.stains.length * 4 + 4; this.oC = o; for (const s of this.sheets) o += s.n * 3; this.oR = o; this.rope = 78 * 16; this.size = o + this.rope;
    this.pb = this.sheets.map(s => new Float32Array(s.pin.length * 3)); this.pp = this.sheets.map(s => new Float32Array(s.n * 3)); this.mix = new Float32Array(this.size);
  }
  slot() { return { a: new Float32Array(this.size), id: null, out: false, scale: 1 }; }
  take(S) {
    const { f } = this, a = S.a, r = f.rig, b = f.body, A = f.arms, M = A.id && A.made[A.id]; S.id = A.id; S.out = A.out; S.scale = r.scale;
    for (let i = 0; i < N; i++) { const o = i * 7, p = r.p[i], q = r.q[i]; a[o] = p.x; a[o + 1] = p.y; a[o + 2] = p.z; a[o + 3] = q.x; a[o + 4] = q.y; a[o + 5] = q.z; a[o + 6] = q.w; }
    let o = this.oA; if (M) { M.g.forEach((g, i) => g.matrix.toArray(a, o + i * 16)); if (M.rope) { M.coil.matrix.toArray(a, o + 32); a[o + 48] = M.rope.visible ? 1 : 0; a[o + 49] = M.coil.visible ? 1 : 0; if (M.rope.visible) a.set(M.rope.instanceMatrix.array, this.oR); } }
    const st = A.mat.steel; a[o + 50] = st.color.r; a[o + 51] = st.color.g; a[o + 52] = st.color.b; a[o + 53] = st.roughness;
    o = this.oV; for (const v of this.vec) { v.toArray(a, o); o += 4; } a[o] = b.dents.on.value; o = this.oS; for (const v of b.stains) { v.toArray(a, o); o += 4; } const m = b.skinned[0].material; a[o] = m.emissive.r; a[o + 1] = m.emissive.g; a[o + 2] = m.emissive.b; a[o + 3] = m.emissiveIntensity;
    o = this.oC; for (const s of this.sheets) { a.set(s.g, o); o += s.n * 3; } return S;
  }
  /** Show the moment k of the way from A to C */
  show(A, C, k, blood = true) {
    const { f, mix: a } = this, x = A.a, y = C.a, r = f.rig, b = f.body, arms = f.arms; if (k <= 0) a.set(x); else for (let i = 0; i < this.oR; i++) a[i] = x[i] + (y[i] - x[i]) * k;
    for (let i = 0; i < N; i++) { const o = i * 7; if (k > 0 && x[o + 3] * y[o + 3] + x[o + 4] * y[o + 4] + x[o + 5] * y[o + 5] + x[o + 6] * y[o + 6] < 0) for (let j = 3; j < 7; j++) a[o + j] = x[o + j] - (y[o + j] + x[o + j]) * k; q4.set(a[o + 3], a[o + 4], a[o + 5], a[o + 6]).normalize(); const R = r.r[i], m = r.bones[i].matrixWorld.compose(v3.set(a[o], a[o + 1], a[o + 2]), q4, s3.setScalar(A.scale)); m4.makeTranslation(-R.x, -R.y, -R.z); m.multiply(m4); }
    // blades
    const same = A.id === C.id && A.out === C.out && k > 0; let o = this.oA; for (const id in arms.made) { const M = arms.made[id], on = id === A.id; for (const g of M.g) g.visible = on; if (M.rope) { M.rope.visible = on && x[o + 48] > .5; M.coil.visible = on && x[o + 49] > .5; } }
    const M = A.id && arms.made[A.id], w = same ? a : x; if (M) { M.g.forEach((g, i) => { g.matrix.fromArray(w, o + i * 16); g.matrixWorldNeedsUpdate = true; }); if (M.rope) { M.coil.matrix.fromArray(w, o + 32); M.coil.matrixWorldNeedsUpdate = true; if (M.rope.visible) { const T = M.rope.instanceMatrix.array, n = this.oR, both = same && y[o + 48] > .5; for (let i = 0; i < this.rope; i++) T[i] = both ? x[n + i] + (y[n + i] - x[n + i]) * k : x[n + i]; M.rope.instanceMatrix.needsUpdate = true; } } }
    const st = arms.mat.steel; st.color.setRGB(a[o + 50], a[o + 51], a[o + 52]); st.roughness = a[o + 53];
    // dents and stains: a place is either hit or not, only the depth moves
    o = this.oV; const nd = this.nd; this.vec.forEach((v, i) => { if (i >= nd * 2 && i !== nd * 3) v.fromArray(a, o); else { v.fromArray(x, o); if (i >= nd && !moved(x, y, o)) v.w = a[o + 3]; } o += 4; }); b.dents.on.value = Math.max(x[o], k > 0 ? y[o] : 0);
    o = this.oS; for (const v of b.stains) { v.fromArray(x, o); if (!blood) v.w = 0; o += 4; } for (const m of [b.skinned[0].material, b.skinned[1].material, b.hangM]) { m.emissive.setRGB(a[o], a[o + 1], a[o + 2]); m.emissiveIntensity = a[o + 3] * (m === b.skinned[0].material ? 1 : .55); }
    // cloth is drawn from recorded points; the cloth being simulated is lent out only for the drawing
    o = this.oC; const P = f.outfit.arr.position, Q = f.outfit.arr.normal; this.sheets.forEach((s, i) => { const p = this.pp[i], pb = this.pb[i], keep = [s.p, s.pb]; for (let j = 0; j < p.length; j++) p[j] = a[o + j]; s.pin.forEach((n, j) => { for (let e = 0; e < 3; e++) pb[j * 3 + e] = p[n * 3 + e]; }); s.p = p; s.pb = pb; s.write(P, Q, s.at, 0); [s.p, s.pb] = keep; o += s.n * 3; }); f.outfit.geo.attributes.position.needsUpdate = f.outfit.geo.attributes.normal.needsUpdate = true;
  }
  at(A, C, k, bone, out) { const o = bone * 7; return out.set(lerp(A.a[o], C.a[o], k), lerp(A.a[o + 1], C.a[o + 1], k), lerp(A.a[o + 2], C.a[o + 2], k)); }
}
const moved = (x, y, o) => x[o] * y[o] + x[o + 1] * y[o + 1] + x[o + 2] * y[o + 2] < .5;

export class Replay {
  /** x: what it needs from the game. hero() and foe() are asked for each time, because they change. */
  constructor(x) {
    Object.assign(this, x); this.on = false; this.casts = new Map(); this.clear(); this.nest = 0; this.el = document.getElementById('replay'); this.wasPad = {};
    const listen = (o, name, k = name) => { const f = o[name].bind(o); o[name] = (...a) => { if (this.rec && !this.nest) this.ev.push({ t: this.t, o, name, f, k, a: a.map(v => v?.isVector3 ? v.clone() : v && typeof v === 'object' && !Array.isArray(v) ? { ...v } : v) }); this.nest++; try { return f(...a); } finally { this.nest--; } }; };
    listen(this.drops, 'burst'); listen(this.drops, 'add'); listen(this.floor, 'splat'); listen(this.rings, 'add', 'ring'); listen(this.trails, 'push', 'trail'); listen(this.sweeps, 'push', 'sweep'); listen(this.sweeps, 'stop', 'sweep'); listen(this.sound, 'play', 'sound'); { const u = this.drops.update.bind(this.drops); this.drops.update = dt => { this.nest++; try { u(dt); } finally { this.nest--; } }; } // drops landing are not events: they land again by themselves
    this.quad = new THREE.Scene(); this.copyM = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 u;uniform sampler2D t;void main(){gl_FragColor=vec4(texture2D(t,u).r,0.,0.,1.);}' }); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.copyM); q.frustumCulled = false; this.quad.add(q); this.eye = new THREE.Camera();
    // any key, tap or button ends it, and does nothing else
    const skip = e => { if (!this.on || this.G.mode !== 'fight') return; if (e.type === 'pointerdown' && e.target.closest?.('nav,#opts')) return; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.stop(); }; addEventListener('keydown', skip, true); addEventListener('pointerdown', skip, true);
  }
  clear() { this.fr = []; this.free ||= []; this.ev = []; this.t = 0; this.last = -1; this.ko = null; this.done = false; this.rec = false; this.pics = []; this.landed = 0; }
  /** A new fight, or back to the title: put everything back and forget it */
  drop() { if (this.on) this.stop(); this.free.push(...this.fr); this.clear(); }
  cast(f) { let c = this.casts.get(f); if (!c) this.casts.set(f, c = new Cast(f)); return c; }
  /** Is this a fight worth remembering? */
  get wanted() { const G = this.G; return G.mode === 'fight' && !G.train && G.stage % 5 === 4 && !this.done; }
  rt() { return new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false }); }
  blit(from, to) { const r = this.renderer, auto = r.autoClear; r.autoClear = false; this.copyM.uniforms.t.value = from.texture; r.setRenderTarget(to); r.render(this.quad, this.eye); r.setRenderTarget(null); r.autoClear = auto; }
  /** Before a step: events in it belong to the moment it ends */
  begin(dt) { this.rec = this.wanted && (this.G.phase === 'fight' || this.G.phase === 'won'); if (this.rec) this.t += dt; }
  /** After a step */
  store() {
    if (!this.rec) return; const h = this.hero(), f = this.foe(), dead = f.hp <= 0 && !this.ko; if (!dead && this.t - this.last < STEP) return; if (this.ko && this.fr.length >= KEEP) return;
    if (this.a !== h || this.b !== f) { this.a = h; this.b = f; this.free.length = 0; this.fr.length = 0; } const A = this.cast(h), C = this.cast(f); let F = this.fr.length >= KEEP ? this.fr.shift() : this.free.pop(); F ||= { t: 0, h: A.slot(), f: C.slot() }; F.t = this.last = this.t; A.take(F.h); C.take(F.f); this.fr.push(F);
    const old = this.t - 4.2; if (!this.ko) { while (this.fr.length > 4 && this.fr[1].t < old) this.free.push(this.fr.shift()); if (this.ev.length > 400 && this.ev[200].t < old) this.ev = this.ev.filter(e => e.t >= old);
      const P = this.pics; if (!P.length || this.t - P.at(-1).t > GAP) { const s = P.length >= SHOTS ? P.shift() : { rt: this.spare?.pop() || this.rt() }; s.t = this.t; this.blit(this.floor.a, s.rt); P.push(s); } }
    if (dead) this.ko = { t: this.t, name: MOVES[h.moveName]?.name || 'The last blow', hero: h.o.name, foe: f.o.name, at: this.fr.length - 1 };
  }
  /** Something to show, but not yet shown: the game waits for it before lighting the lantern */
  get due() { return !!this.ko && !this.done && this.wanted && this.G.phase === 'won'; }
  get ready() { const f = this.foe(); return this.due && (this.landed = !f.up && f.thud ? (this.landed || this.t) : 0, this.landed && this.t - this.landed > .22 || this.G.pt > 3.4); }

  // ---------- playing it back ----------
  start() {
    const k = this.ko.t, last = this.G.stage >= this.total - 1, end = this.fr.at(-1).t - k, far = Math.max(this.fr[0].t - k + .02, last ? -2.7 : -1.6), A = this.A = this.cast(this.a), C = this.C = this.cast(this.b); this.big = last; this.rec = false; this.landed = 0;
    this.live = { h: A.take(A.slot()), f: C.take(C.slot()), floor: { a: this.floor.a, b: this.floor.b, wait: this.floor.wait, q: this.floor.q }, drops: Object.fromEntries(['p', 'v', 's', 'k', 'life', 'max', 'next'].map(n => [n, this.drops[n]])), punch: this.film.punch.value, fov: this.camera.fov, bend: this.sound.bend };
    const D = this.drops; for (const n of ['p', 'v', 's', 'k', 'life', 'max']) D[n] = new D[n].constructor(D[n].length); this.pair ||= [this.rt(), this.rt()]; this.floor.q = []; this.on = true; this.real = 0; this.i = -1; this.flash = 0; this.shake = 0; this.punch = 0; this.sound.bend = .62;
    // the stage: which way the blow went, and where there is room for a camera
    const F = this.fr[this.ko.at], h = A.at(F.h, F.h, 0, B.chest, V()), f = C.at(F.f, F.f, 0, B.chest, V()); this.dir = V().subVectors(f, h).setY(0); if (this.dir.lengthSq() < 1e-4) this.dir.set(1, 0, 0); this.gap = this.dir.length(); this.dir.normalize(); this.hit = h.clone().lerp(f, .62); this.perp = V(this.dir.z, 0, -this.dir.x); this.yaw = Math.atan2(this.dir.x, this.dir.z);
    const room = s => { let r = 0; for (const u of [-.4, .5]) { const p = this.place(this.hit.clone().addScaledVector(this.perp, s * 3.4).addScaledVector(this.dir, u * 3)); r += p.distanceTo(this.hit) + (p.z > this.hit.z ? .8 : 0); } return r; }; this.side = room(1) > room(-1) ? 1 : -1;
    const a = Math.max(far, -2.7), mid = -.13;
    this.plan = last ? [
      { shot: 'low', from: a, to: mid, sec: Math.max(1.4, (mid - a) * 1.75) }, { shot: 'orbit', from: mid, to: .20, sec: 3.6, freeze: .42, card: 1 },
      { shot: 'over', from: Math.max(far, -.62), to: .16, sec: 3.0, freeze: .62 }, { shot: 'wide', from: .16, to: Math.max(.3, end), sec: 1.4 + Math.max(.3, end) * 1.9, bolt: .22 }]
      : [{ shot: 'low', from: a, to: mid, sec: Math.max(1.1, (mid - a) * 1.45) }, { shot: 'orbit', from: mid, to: .18, sec: 2.7, freeze: .42, card: 1 }, { shot: 'wide', from: .18, to: Math.max(.3, end), sec: .8 + Math.max(.3, end) * 1.5, bolt: .16 }];
    const e = this.el; e.querySelector('b').textContent = this.ko.name; e.querySelector('p').textContent = last ? `${this.ko.hero} defeats ${this.ko.foe}. The temple is won.` : `${this.ko.hero} defeats ${this.ko.foe}`; e.classList.remove('card'); document.body.dataset.replay = ''; e.querySelector('small').textContent = document.body.classList.contains('touch') ? 'Tap to skip' : 'Press any key to skip'; const pad = navigator.getGamepads?.()[0]; this.wasPad = pad ? pad.buttons.map(b => b.pressed) : [];
    this.sound.play('swell'); this.cut(0);
  }
  /** Go to shot i, winding back (or on) to where it starts */
  cut(i) {
    const p = this.plan[this.i = i], at = this.ko.t + p.from; this.u = 0; this.film.cut = true; this.fresh = true; if (i && Math.abs(at - this.s) < 1e-3) return; const run = i && at > this.s; if (run) return; this.s = at; // carrying on from the last shot keeps its blood in the air
    this.drops.life.fill(0); this.trails.clear(); this.sweeps.clear(); for (const r of this.rings.r) r.m.visible = false; let P = this.pics[0]; for (const q of this.pics) if (q.t <= at) P = q; const [a, b] = this.pair; if (P) { this.blit(P.rt, a); this.blit(P.rt, b); } this.floor.a = a; this.floor.b = b; this.floor.tex.value = a.texture; this.floor.wait = 0; this.floor.q.length = 0; if (!this.G.blood) this.floor.clear(); this.e = this.ev.findIndex(e => e.t > at); if (this.e < 0) this.e = this.ev.length;
  }
  update(raw) {
    const pad = navigator.getGamepads?.()[0]; if (pad) { const hit = pad.buttons.some((b, i) => b.pressed && !this.wasPad[i]); this.wasPad = pad.buttons.map(b => b.pressed); if (hit) return this.stop(); }
    let p = this.plan[this.i]; this.real += raw; this.u += raw / p.sec; if (this.u >= 1) { if (this.i + 1 >= this.plan.length) return this.stop(); this.cut(this.i + 1); p = this.plan[this.i]; }
    const { u, G } = this, k = this.ko.t; let to; if (p.freeze) { const c = p.freeze; to = u < c ? p.from * (1 - u / c) ** 2.1 : p.to * ((u - c) / (1 - c)) ** 2.3; } else to = lerp(p.from, p.to, p.shot === 'wide' ? 1 - (1 - u) ** 1.35 : 1 - (1 - u) ** 1.5); to = Math.max(this.s, k + to); const from = this.s, ds = to - from; this.s = to;
    // the same sounds, blood and sparks, at the same moments
    this.nest++; try { while (this.e < this.ev.length && this.ev[this.e].t <= to + 1e-6) { const e = this.ev[this.e++]; if (!G.blood && (e.k === 'splat' || (e.k === 'burst' ? e.a[3] === 1 || e.a[3] === 2 : e.k === 'add' ? e.a[7] === 1 || e.a[7] === 2 : e.k === 'sound' && e.a[0] === 'blood'))) continue; if (e.k === 'sound' && (HUSH.has(e.a[0]) || p.shot === 'over' && e.t < k - .05)) continue; e.f(...e.a); } } finally { this.nest--; }
    if (from < k && to >= k - 1e-4 || this.struck !== this.i && p.freeze && u > p.freeze) { if (this.struck !== this.i) { this.struck = this.i; this.sound.play('freeze', this.big ? 1.2 : 1); this.shake = 1; this.punch = 1.1; } }
    if (p.card && u > p.freeze * .82) this.el.classList.add('card'); if (p.bolt && u > p.bolt && this.bolted !== this.i) { this.bolted = this.i; this.flash = 1; this.sound.play('thunder', .8); }
    this.show(to); U.time.value += ds; G.dt = ds; this.nest++; this.drops.update(ds); this.nest--; this.camera0(p, u, raw); this.trails.update(ds, this.camera); this.sweeps.update(ds); this.rings.update(ds); this.temple.update(ds, U.time.value, U.wind.value);
    this.flash = Math.max(0, this.flash - raw * 1.1); const T = this.real, fl = this.flash > 0 ? this.flash ** 2 * (.62 + .38 * Math.sin(T * 71) * Math.sin(T * 43)) : 0; U.flash.value = this.calm ? fl * .12 : fl; this.shake *= Math.exp(-5 * raw); this.punch *= Math.exp(-7 * raw); this.film.punch.value = this.calm ? 0 : this.punch; this.sound.music(0);
  }
  show(t) { const F = this.fr; let a = 0, b = F.length - 1; while (b - a > 1) { const m = a + b >> 1; F[m].t <= t ? a = m : b = m; } const X = F[a], Y = F[b], k = clamp((t - X.t) / Math.max(1e-5, Y.t - X.t), 0, 1), bl = this.G.blood; if (k >= 1) { this.A.show(Y.h, Y.h, 0, bl); this.C.show(Y.f, Y.f, 0, bl); } else { this.A.show(X.h, Y.h, k, bl); this.C.show(X.f, Y.f, k, bl); } this.now = [X, Y, k]; }
  /** Keep a camera inside the courtyard and out of the pillars */
  place(p) { const r = Math.hypot(p.x, p.z); if (r > 8.4) { p.x *= 8.4 / r; p.z *= 8.4 / r; } for (const [ox, oz, R] of this.temple.obstacles) { const dx = p.x - ox, dz = p.z - oz, l = Math.hypot(dx, dz) || 1e-3; if (l < R + .4) { p.x = ox + dx / l * (R + .4); p.z = oz + dz / l * (R + .4); } } p.y = Math.max(.14, p.y); return p; }
  camera0(p, u, raw) {
    const [X, Y, k] = this.now, h = this.A.at(X.h, Y.h, k, B.chest, V()), f = this.C.at(X.f, Y.f, k, B.chest, V()), cam = this.camera, asp = cam.aspect, slim = asp < 1.45 ? 1 + (1.45 - asp) * .7 : 1, s = this.side, e = smooth(0, 1, u), swing = this.calm ? .2 : 1, P = V(), L = V(); let fov = 40;
    const mid = h.clone().lerp(f, .5), gap = Math.hypot(h.x - f.x, h.z - f.z), high = Math.max(h.y, f.y);
    if (p.shot === 'low') { P.copy(mid).addScaledVector(this.perp, s * (2.5 + gap * .55 - e * .5 * swing) * slim).addScaledVector(this.dir, (1.35 - e * .7 * swing) * slim); P.y = .30 + e * .10; L.copy(h).lerp(f, .45); L.y = lerp(.98, high, .55); fov = 44; }
    else if (p.shot === 'orbit') { const D = (1.95 + this.gap * .75) * slim, a = this.yaw + s * (Math.PI / 2) + s * lerp(-.75, .85, e) * swing; P.set(this.hit.x + Math.sin(a) * D, 0, this.hit.z + Math.cos(a) * D); L.copy(this.hit).lerp(mid, .45); L.y = this.hit.y - .02; P.y = Math.max(.35, L.y + lerp(-.30, .22, e)); fov = 42; }
    else if (p.shot === 'over') { P.copy(this.hit).addScaledVector(this.perp, -s * (1.95 + this.gap * .62) * slim).addScaledVector(this.dir, -(.9 + e * .35 * swing) * slim); P.y = lerp(1.75, 1.45, e) + Math.max(0, this.hit.y - 1.3) * .7; L.copy(f).lerp(h, .3); fov = 42; }
    else { P.copy(mid).addScaledVector(this.perp, s * (4.0 + gap * .75) * slim).addScaledVector(this.dir, (-.9 + e * .5 * swing) * slim); P.y = .62 + e * .25; L.copy(mid); L.y = Math.max(.72, high * .62); fov = 40; }
    this.place(P); if (this.fresh) { this.look = L.clone(); this.fresh = false; } else this.look.lerp(L, 1 - Math.exp(-raw * 9)); const T = this.real, q = this.calm ? 0 : this.shake * .035; P.x += Math.sin(T * 91) * q; P.y += Math.sin(T * 113 + 1) * q; cam.position.copy(P); cam.lookAt(this.look);
    // open the lens until both fighters are in the picture
    let need = 0; const r = V(), g = V(), inv = cam.quaternion.clone().invert(); for (const [o, S, W] of [[this.A, X.h, Y.h], [this.C, X.f, Y.f]]) for (const b of [B.head, B.pelvis, B.ft, B.ft + 5]) { if ((p.shot === 'orbit' || p.shot === 'over') && b > B.pelvis) continue; r.copy(o.at(S, W, k, b, g)).sub(P).applyQuaternion(inv); const z = Math.max(.3, -r.z), m = b === B.head ? .22 : .12; need = Math.max(need, (Math.abs(r.y) + m) / z / .80, (Math.abs(r.x) + m) / z / asp); } fov = clamp(Math.atan(need) * 360 / Math.PI, fov, 82); this.fov = this.film.cut ? fov : damp(this.fov, fov, 6, raw);
    cam.fov = this.fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); this.film.focus.value = P.distanceTo(p.shot === 'orbit' ? this.hit : this.look);
  }
  /** Ink on wet paper: colour drains away except for the red */
  grade(film) { const p = this.plan[this.i], n = p.freeze ? 1 - Math.min(1, Math.abs(this.u - p.freeze) / .35) : 0; film.hurt.value = 0; film.drain.value = p.freeze ? .70 + .28 * n : p.shot === 'low' ? .58 : lerp(.70, .25, this.u); film.exposure.value = 1.12 + .14 * n; film.rush.value = this.calm ? 0 : .42 * n * n; }
  /** Hand everything back as it was */
  stop() {
    if (!this.on) return; const L = this.live; this.on = false; this.done = true; this.A.show(L.h, L.h, 0, this.G.blood); this.C.show(L.f, L.f, 0, this.G.blood); Object.assign(this.drops, L.drops); Object.assign(this.floor, L.floor); this.floor.tex.value = this.floor.a.texture; this.trails.clear(); this.sweeps.clear(); for (const r of this.rings.r) r.m.visible = false; this.film.punch.value = L.punch; this.film.rush.value = 0; this.film.cut = true; this.sound.bend = L.bend; this.live = null; this.struck = this.bolted = undefined; U.flash.value = 0;
    delete document.body.dataset.replay; this.el.classList.remove('card'); this.free.push(...this.fr); this.fr = []; this.ev = []; (this.spare ||= []).push(...this.pics.map(p => p.rt)); this.pics = []; this.ended?.();
  }
  /** Blood switched off while it plays: clean the fight underneath too */
  clean() { if (!this.on) return; const o = this.floor, now = [o.a, o.b]; o.a = this.live.floor.a; o.b = this.live.floor.b; o.clear(); [o.a, o.b] = now; this.live.floor.q.length = 0; this.live.drops.life.fill(0); for (const S of [this.live.h, this.live.f]) { const C = S === this.live.h ? this.A : this.C, n = C.f.body.stains.length; for (let i = 0; i < n; i++) S.a[C.oS + i * 4 + 3] = 0; } }
}
