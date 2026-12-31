// A fighter: movement, attack timing, being hit, footwork, and turning all of that into a pose each frame.
import * as THREE from 'three';
import { clamp, lerp, smooth, damp } from './shared.js';
import { Rig, B } from './rig.js';
import { GUARD, STANCE, POSES, MOVES, REACT } from './moves.js';
import { STYLES, ARMS } from './styles.js';
import { NONE } from './powers.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), TAU = Math.PI * 2, wrap = a => a - TAU * Math.round(a / TAU);
// poses are flattened into plain arrays so they can be mixed quickly
const LAY = {}; let SIZE = 1; for (const k in GUARD) { LAY[k] = [SIZE, Math.max(GUARD[k].length, k[0] === 'w' ? 3 : 0)]; SIZE += LAY[k][1]; }
function flat(stance, over) { const a = new Float32Array(SIZE); a[0] = over?.spin || 0; for (const k in LAY) { const s = over?.[k] || stance[k], [o, n] = LAY[k]; for (let i = 0; i < n; i++) a[o + i] = s[i] || 0; } return a; }
const EASE = { in: t => t * t * (1.6 - .6 * t), out: t => 1 - (1 - t) ** 2.4, io: t => t * t * (3 - 2 * t) };
const AIM = { head: [B.head, V(0, 1.665, 0), .115], chest: [B.chest, V(0, 1.33, 0), .055], belly: [B.spine, V(0, 1.13, 0), .05], leg: [B.kn + 5, V(-.068, .42, 0), .045] };
export const ARENA = 5.3;
const TURNS = [0, LAY.flip[0], LAY.flip[0] + 1, ...[0, 1, 2].flatMap(i => [LAY.wa[0] + i, LAY.wb[0] + i])];

export class Fighter {
  constructor(o) {
    this.o = o; this.mods = NONE; this.aff = null; this.arms = null; this.armed = false; this.rig = new Rig(); this.scale = o.scale || 1; this.stance = STANCE[o.stance || 'student']; this.base = flat(this.stance); this.cache = new Map(); this.cur = this.base.slice(); this.from = this.base.slice();
    this.P = { spin: 0 }; for (const k in LAY) this.P[k] = this.cur.subarray(LAY[k][0], LAY[k][0] + LAY[k][1]);
    this.pos = V(); this.vel = V(); this.push = V(); this.yaw = 0; this.feet = [0, 1].map(() => ({ pos: V(), yaw: 0, pitch: 0, plant: V(), pyaw: 0, step: -1, from: V(), fyaw: 0, dur: .2, air: false })); this.lean = [0, 0, 0, 0]; this.lv = [0, 0, 0, 0]; this.events = []; this.seed = Math.random() * 10; this.maxHp = o.hp || 100; this.reset(0, 0, 0);
  }
  reset(x, z, yaw) { this.recent = []; this.aff = null; this.pos.set(x, 0, z); this.vel.set(0, 0, 0); this.push.set(0, 0, 0); this.yaw = yaw; this.hp = this.maxHp; this.bal = 0; this.focus = 0; this.sta = 100; this.owe = 0; this.staWait = 0; this.winded = false; this.state = 'idle'; this.t = 0; this.move = null; this.anim = null; this.blend = 1; this.inv = 0; this.blockT = 9; this.lastBlock = 9; this.combo = []; this.balWait = 0; this.cur.set(this.base); this.from.set(this.base); this.lean.fill(0); this.lv.fill(0); this.clock = 0; this.lastHurt = -9; this.dodgedAt = -9; this.y = 0; this.vy = 0; this.up = false; this.jug = 0; this.run = 0; this.airN = 0; this.jumps = 0; this.hitN = 0; this.slammed = false; this.dip = 0; for (const i of [0, 1]) { const f = this.feet[i]; this.footGoal(i, f.plant); f.pos.copy(f.plant); f.pyaw = f.yaw = yaw + this.base[LAY[i ? 'aR' : 'aL'][0]]; f.step = -1; f.air = false; } }
  /** The school this fighter is using right now: their own fists, or the weapon in their hands */
  get school() { return this.armed ? ARMS[this.arms.id] : STYLES[this.o.style || this.o.id] || STYLES.gate; }
  get weapon() { return this.armed ? this.arms.id : null; }
  /** Carry a weapon (or none). out: already in the hands */
  equip(id, out = false) { if (!this.arms) return; if (this.arms.id !== id) this.arms.carry(id); this.setOut(!!id && out); this.arms.max = 9; }
  setOut(on) { this.armed = !!(on && this.arms?.id); if (this.arms) this.arms.out = this.armed; const W = this.armed ? ARMS[this.arms.id] : null, st = W ? W.stance : STANCE[this.o.stance || 'student']; this.rig.hold = W ? { grip: W.grip } : null; if (this.stance === st) return; this.stance = st; this.cache.clear(); this.base = flat(st); if (W) for (const k of ['wa', 'wb', 'wl']) { const [i, n] = LAY[k]; for (let j = 0; j < n; j++) this.cur[i + j] = this.from[i + j] = this.base[i + j]; } }
  /** Draw the weapon, or put it away. Quick enough to slip between two blows. */
  swap() { if (!this.arms?.id) return false; this.settle(); this.begin('draw', REACT.draw, .05); this.want = !this.armed; this.events.push({ k: 'draw' }); return true; }
  /** Moves cost breath. At zero you are winded, and must recover a little before you can attack, jump or dodge. */
  spend(n) { if (!this.tires || n <= 0) return; this.sta -= n * this.mods.thrift; this.staWait = .5; if (this.sta <= 0) { this.sta = 0; if (!this.winded) { this.winded = true; this.events.push({ k: 'winded' }); } } }
  /** An attack is only paid for if it misses or is blocked. Landing it clears the debt. */
  settle() { const n = this.owe; this.owe = 0; if (n) this.spend(n); }
  get busy() { return this.state !== 'idle' && this.state !== 'block'; }
  /** Lying down or out: cannot be hit */
  get helpless() { return ['fall', 'down', 'rise', 'ko'].includes(this.state); }
  get forward() { return V(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  begin(state, anim, blend = .06) { this.from.set(this.cur); for (const j of TURNS) this.from[j] = wrap(this.from[j]); this.state = state; this.anim = anim; this.t = 0; this.move = null; this.landed = this.iron = false; this.blendDur = blend; this.blend = 0; if (state !== 'attack') this.combo = []; }
  idle(blend = .14) { this.begin('idle', null, blend); }
  attack(name) { (this.recent ||= []).unshift(name); this.recent.length = Math.min(7, this.recent.length); const m = MOVES[name]; this.settle(); if (this.tires && !m.special) { this.owe = clamp(m.multi ? 18 : 3 + m.dmg * .8, 6, 18) * (m.edge ? 1.3 : 1); this.staWait = .5; } this.tempo = Math.random() < (this.o.feint || 0) ? .42 + Math.random() * .25 : 1; // some blows hang in the air before they come
    this.begin('attack', m, 0); this.move = m; this.moveName = name; this.combo = [...this.combo, name]; this.hitN = 0; this.hopped = this.quaked = this.countering = false; if (this.up && m.vy) { this.hopped = true; this.vy = Math.max(this.vy, m.slam ? 2.6 : 1.7); this.airN++; } this.id = (this.id || 0) + 1; this.events.push({ k: m.special ? 'charge' : 'effort', heavy: m.heavy, arm: m.edge ? this.weapon : null }); this.slipped = false; if (this.arms) this.arms.max = 9; if (m.heavy) this.warn(); }
  /** Stop taking it: a blow that light hits cannot interrupt */
  /** An enemy's red blow always gives a person enough time to see the yellow ring and dodge */
  warn() { const d = this.o.glow; if (d == null) return; const m = this.move, w = this.o.wind || 1, r = m.vy || m.multi ? clamp(w, .85, 1.3) : w; this.tempo = Math.min(this.tempo, Math.max(.01, m.hit[0] - .05) / (r * (.42 - .06 * d))); }
  surge(name) { this.attack(name); this.iron = true; this.bal = 0; this.run = 0; this.tempo = 1; this.warn(); this.events.push({ k: 'charge' }, { k: 'surge' }); }
  get guardAnim() { const W = ARMS[this.arms.id]; return W.guardAnim ||= { keys: [{ ...W.guard, p: [0, .80, -.13], t: .05, e: 'out' }, { ...W.guard, t: .2, e: 'io' }] }; }
  jump(x = 0, z = 0) { this.spend(12); const twice = this.up; this.begin('jump', twice ? REACT.somersault : REACT.jump, .05); this.up = true; this.vy = twice ? 4.4 : 5.0; this.jumps++; const f = this.forward; this.vel.copy(f).multiplyScalar(z * 3.8).addScaledVector(V(f.z, 0, -f.x), x * 3.2); this.events.push({ k: 'leap' }); }
  /** Flip out of a beating */
  escape() { const f = this.forward; this.jug = this.run = 0; this.slammed = false; this.begin('dodge', REACT.flipB, .05); this.push.copy(f).multiplyScalar(-5.4); this.up = true; this.vy = Math.max(2.8, 3.2 - this.y); this.inv = .42; this.events.push({ k: 'leap' }); }
  /** The blow being struck right now */
  get blow() { const w = this.move.w; return w[Math.min(this.hitN, w.length - 1)]; }
  dodge(ax, az) { // ax: sideways (+ left), az: forward
    this.spend(18);
    const f = this.forward, l = V(f.z, 0, -f.x), side = Math.abs(ax) > Math.abs(az) && ax !== 0; this.begin('dodge', REACT[side ? ax > 0 ? 'dodgeL' : 'dodgeR' : 'dodgeB'], .04); const d = side ? l.multiplyScalar(Math.sign(ax)).addScaledVector(f, .25) : f.multiplyScalar(az > 0 ? 1 : -1); this.push.copy(d).multiplyScalar(6.6); this.inv = .27; this.dodgeGap = this.clock - this.dodgedAt; this.dodgedAt = this.clock; this.events.push({ k: 'dodge' }); }
  canChain() { return this.state === 'idle' || this.state === 'block' || this.state === 'attack' && this.t > this.move.next; }
  key(pose) { let a = this.cache.get(pose); if (!a) this.cache.set(pose, a = flat(this.stance, pose)); return a; }
  sample(anim, t, out) { const K = anim.keys; let i = 0; while (i < K.length - 1 && t > K[i].t) i++; const b = K[i], a = i ? this.key(K[i - 1]) : this.from, t0 = i ? K[i - 1].t : 0, B2 = this.key(b), e = EASE[b.e](clamp((t - t0) / (b.t - t0))); for (let j = 0; j < SIZE; j++) out[j] = a[j] + (B2[j] - a[j]) * e; }
  /** Takes a blow. Returns 'hit', 'block', 'parry' or 'miss' */
  receive(from, m) {
    if (this.inv > 0 || this.helpless) return 'miss'; const flying = this.up && this.y > .12;
    const d = V().subVectors(this.pos, from.pos).setY(0).normalize(), facing = this.forward.dot(d) < -.2;
    if (this.state === 'attack' && this.move.guard && facing && !m.heavy && !from.iron && this.t > this.move.guard[0] && this.t < this.move.guard[1]) { this.push.copy(d).multiplyScalar(m.push * .3); return 'deflect'; } // a spinning weapon turns blows aside
    const bare = m.edge && !this.armed;
    if (this.state === 'block' && facing && !m.heavy && !from.iron) {
      if (this.blockT < (this.o.parry || .20) && this.lastBlock > .32) { this.begin('parry', REACT.parry, .03); this.focus = Math.min(100, this.focus + 18); from.bal += 30; from.begin('hit', REACT.stagger, .06); from.t = .0; from.stun = .75; from.push.copy(d).multiplyScalar(-2.0); from.checkBalance(); return 'parry'; }
      this.spend(m.dmg * (bare ? .85 : .7)); this.hurt(m.dmg * (bare ? .28 : .12) * (from.o.power || 1)); this.bal += m.bal * (bare ? .9 : .75); this.balWait = 1.1; this.push.copy(d).multiplyScalar(m.push * .55); this.anim = this.armed ? this.guardAnim : REACT.guard; this.from.set(this.cur); this.t = 0; if (this.hp <= 0) this.ko(d, m); else this.checkBalance(); return 'block';
    }
    const open = this.state === 'hit' && this.anim === REACT.stagger; this.run++; this.hurt(m.dmg * (from.o.power || 1) * (open ? 1.35 : 1) * (this.iron && !m.special ? .3 : 1) * (from.iron ? 1.4 : 1) * Math.max(.4, 1 - .07 * this.jug) * Math.max(.5, 1 - .03 * this.run)); this.bal += m.bal; this.balWait = 1.4;
    const s = this.scale, k = m.push * .5; this.kick(-k * .35, (m.side || 0) * .5, m.aim === 'head' ? -k * .9 : k * .2, (m.side || 0) * 1.2);
    if (this.hp <= 0) { this.ko(d, m); return 'hit'; }
    if (this.o.armor && !flying && !m.special && !m.down && m.dmg < 9 && this.state === 'attack') return 'hit';
    if (this.o.armor && this.state === 'attack' && this.move.heavy && !m.special) return 'hit';
    if (this.iron && this.state === 'attack' && !m.special) return 'hit'; // powering through
    this.push.copy(d).multiplyScalar((m.pull ? -m.pull : m.push) / s);
    if (flying || m.launch && !(this.o.armor && !m.special && this.bal < 70)) { // up into the air, or kept there
      this.jug++; this.begin('air', REACT.fall, .04); this.up = true; this.slammed = !!m.slam; this.vy = m.slam ? -9 : m.launch ? Math.max(3.2, m.launch - this.y * 1.2) : m.down ? 3.0 : Math.max(1.2, (m.lift || 3.0) - this.jug * .10); this.push.copy(d).multiplyScalar(m.down && !m.slam ? m.push : m.pull ? -m.pull * .5 : Math.min(1.4, m.push * .4)); if (this.bal >= 100) this.bal = 0; return 'hit';
    }
    if (m.down && !(this.o.armor && !m.special && this.bal < 100)) { if (this.bal >= 100) this.bal = 0; this.begin('fall', REACT.fall, .03); this.push.copy(d).multiplyScalar(Math.max(3.4, m.push)); this.up = true; this.vy = m.slam ? .6 : 1.9; return 'hit'; }
    this.begin('hit', REACT[m.side && m.aim === 'head' ? 'side' : m.aim] || REACT.chest, .03); this.stun = m.stun; this.checkBalance(); return 'hit';
  }
  hurt(d) { this.hp = Math.max(this.deathless ? 1 : 0, this.hp - d * this.mods.tough); this.lastHurt = this.clock; }
  /** Doing the same thing again and again: they have read it, and it hurts less */
  get stale() { const n = this.recent.filter(k => k === this.recent[0]).length; return this.move?.special || n < 3 ? 1 : Math.max(.4, .72 ** (n - 2)); }
  checkBalance() { if (this.iron && this.state === 'attack') return; if (this.bal >= 100 && this.hp > 0) { this.bal = 0; this.begin('hit', REACT.stagger, .06); this.stun = 1.35; this.events.push({ k: 'broken' }); } }
  ko(d, m) { this.begin('ko', REACT.fall, .03); this.push.copy(d).multiplyScalar(m.slam ? 1.5 : Math.max(4.2, m.push * 1.1)); this.up = true; this.slammed = !!m.slam; this.vy = m.slam ? -9 : m.launch ? m.launch : 2.4 + Math.min(1.6, m.dmg * .05); this.events.push({ k: 'ko' }); }
  kick(chP, chR, hdP, hdY) { this.lv[0] += chP * 3; this.lv[1] += chR * 3; this.lv[2] += hdP * 3; this.lv[3] += hdY * 3; }

  land() {
    const hard = -this.vy; this.y = 0; this.vy = 0; this.up = false; this.airN = this.jumps = 0; this.dip = Math.min(.16, hard * .022); this.events.push({ k: 'land', hard, slam: this.slammed }); const st = this.state;
    if (this.slammed && (st === 'air' || st === 'ko')) { this.slammed = false; this.up = true; this.vy = 2.9; return; } // driven into the stone, and bounced
    if (st === 'air') { this.begin('fall', REACT.fall, .05); this.t = .36; this.jug = 0; } else if (this.helpless) this.t = Math.max(this.t, .36); else if (st === 'jump' || st === 'dodge') this.idle(.12); else if (st === 'attack' && !this.move.ground) this.idle(.16);
  }
  /** inp: {x: strafe left+, z: forward+, block} */
  update(dt, opp, inp) {
    if (this.owe && (this.state !== 'attack' || this.t > this.move.w.at(-1).hit[1] + .02)) this.settle();
    if (this.tires) { this.staWait -= dt; if (this.staWait < 0) this.sta = Math.min(100, this.sta + dt * this.mods.breath * (this.state === 'block' ? 16 : this.winded ? 30 : 36)); if (this.winded && this.sta >= 30) this.winded = false; }
    this.clock += dt; this.inv -= dt; this.balWait -= dt; if (this.balWait < 0) this.bal = Math.max(0, this.bal - 16 * dt); const to = V().subVectors(opp.pos, this.pos).setY(0), dist = to.length() || .01, want = Math.atan2(to.x, to.z); let st = this.state;
    const rate = st === 'attack' && (this.move.vy || this.move.multi) ? clamp(this.t < this.move.hit[0] - .05 ? this.o.wind || 1 : this.o.speed || 1, .85, 1.3) : st === 'attack' ? this.t < this.move.hit[0] - .05 ? this.o.wind || 1 : this.o.speed || 1 : 1; this.t += dt * (st === 'attack' && this.t < this.move.hit[0] - .05 ? rate * this.tempo : rate); this.blend = Math.min(1, this.blend + dt / Math.max(.001, this.blendDur || .1));
    if (this.up && (this.helpless || st === 'air')) this.t = Math.min(this.t, .13 + smooth(1.5, -4, this.vy) * .12); if (st !== 'hit' && st !== 'air') { this.calm = (this.calm || 0) + dt; if (this.calm > .4) this.run = 0; } else this.calm = 0;
    // state changes
    if (st === 'idle' || st === 'block') { if (inp.block && st !== 'block') { this.begin('block', this.armed ? { keys: [{ ...ARMS[this.arms.id].guard, e: 'io', t: .08 }] } : { keys: [{ ...POSES.block, t: .08 }] }, 0); this.lastBlock = this.blockT; this.blockT = 0; } else if (!inp.block && st === 'block') { this.idle(.12); this.blockT = 0; } }
    this.blockT += dt; if (st !== 'block') this.lastBlock = Math.max(this.lastBlock, 0) + dt;
    if (st === 'attack' && this.t >= this.anim.keys.at(-1).t || st === 'dodge' && this.t > (this.anim === REACT.flipB ? .44 : .34)) { if (this.up) this.begin('jump', REACT.drop, .1); else this.idle(.05); } else if (st === 'draw') { if (this.t > .10 && this.armed !== this.want) { const c = this.from.slice(); this.setOut(this.want); this.from.set(c); } if (this.t > .26) this.idle(.08); } else if (st === 'parry' && this.t > .26) this.idle(.08); else if (st === 'hit' && this.t > this.stun) this.idle(.18); else if (st === 'fall' && this.t > (this.o.quick || .85)) this.begin('rise', this.o.kip ? REACT.kip : REACT.rise, .05); else if (st === 'rise' && this.t > this.anim.keys.at(-1).t) { this.idle(.05); this.inv = .25; } else if (st === 'show' && this.t > this.anim.keys.at(-1).t) this.idle(.05);
    // heading and ground movement
    st = this.state;
    if (!this.helpless && st !== 'hit' && st !== 'air' && st !== 'show') { const turn = st === 'attack' ? this.t < this.move.hit[0] - .04 ? 7 : 0 : 13; this.yaw += wrap(want - this.yaw) * (1 - Math.exp(-turn * dt)); }
    const f = this.forward, go = V(); if (this.state === 'idle' || this.state === 'block') { const s = (this.state === 'block' ? .8 : inp.z > 0 ? 2.5 : 2.0) * (this.o.walk || 1) * (this.winded ? .7 : 1); go.copy(f).multiplyScalar(inp.z).addScaledVector(V(f.z, 0, -f.x), inp.x); if (go.length() > 1) go.normalize(); go.multiplyScalar(s); }
    if (this.state === 'attack') { const m = this.move, [a, b] = m.stepAt || [0, m.multi && !m.vy ? m.hit[1] : m.hit[0] + .02]; if (m.back) { if (this.t < m.hit[1]) go.copy(f).multiplyScalar(-m.back * (this.t < m.hit[0] ? 1 : .4)); } else if (this.t > a && this.t < b) { const gap = dist - m.reach * .80, left = Math.max(.04, (b - this.t) / rate); go.copy(f).multiplyScalar(clamp(m.multi ? gap * 12 : gap / left, -.6, m.step * 2.1)); } }
    if (this.state === 'attack') { const m = this.move; if (m.vy && !this.hopped && this.t >= m.at) { this.hopped = true; this.up = true; this.vy = m.vy * (m.launch || m.slam || m.special || opp.y > .3 ? 1 : .8); this.events.push({ k: 'leap' }); } if (m.fly && this.up && this.t >= (m.flyAt ?? m.at) && this.t < m.hit[1]) { const gap = dist - m.reach * .72; go.copy(f).multiplyScalar(m.fly < 0 ? m.fly : clamp(gap * 9, -.4, m.fly)); } else if (this.up && m.vy) go.set(0, 0, 0); }
    if (this.state === 'jump') go.copy(this.vel).addScaledVector(f, inp.z * 1.2).addScaledVector(V(f.z, 0, -f.x), inp.x * 1.2).clampLength(0, 4);
    if (this.up) { const m = this.state === 'attack' ? this.move : null; this.vy -= (m?.grav ?? (this.state === 'air' ? 11.5 + this.jug * .5 : 13)) * dt; this.y += this.vy * dt; if (this.y <= 0 && this.vy < 0) this.land(); }
    this.dip = damp(this.dip, 0, 9, dt); const q = this.state === 'attack' ? 26 : this.state === 'jump' ? 5 : 11; this.vel.x = damp(this.vel.x, go.x, q, dt); this.vel.z = damp(this.vel.z, go.z, q, dt);
    this.push.multiplyScalar(Math.exp(-(this.helpless ? 3.4 : this.state === 'dodge' ? 6.2 : 5.5) * dt)); this.pos.addScaledVector(this.vel, dt).addScaledVector(this.push, dt); const r = Math.hypot(this.pos.x, this.pos.z); if (r > ARENA) { this.pos.multiplyScalar(ARENA / r); }
    this.pose(dt, opp, dist);
  }
  pose(dt, opp, dist) {
    const c = this.cur, P = this.P, T = this.clock + this.seed;
    if (this.anim) this.sample(this.anim, this.t, c); else c.set(this.base);
    if (this.blend < 1 && (!this.anim || this.blendDur > 0)) { const e = smooth(0, 1, this.blend); for (let j = 0; j < SIZE; j++) c[j] = lerp(this.from[j], c[j], e); }
    P.spin = c[0]; if (this.arms?.id === 'dart' && this.armed && this.state !== 'attack' && this.state !== 'block') P.wa[1] -= T * 10 % TAU; // the dart never hangs still
    P.p[1] -= this.dip; if (this.up && this.y > .03) P.gL[0] = P.gR[0] = 1;
    // breathing and small weight shifts keep a standing body alive
    const calm = this.up ? 0 : this.helpless ? .35 : this.state === 'attack' ? 0 : 1, br = Math.sin(T * 2.3) * calm, sw = Math.sin(T * 1.1) * calm; P.p[1] += br * .006; P.p[0] += sw * .012; P.c[1] += br * .012; P.c[0] += sw * .02; P.L[1] += br * .012 + Math.sin(T * 1.7) * .008 * calm; P.R[1] += br * .010; P.L[2] += sw * .012; P.R[0] += sw * .008;
    if (this.state === 'idle' || this.state === 'block') { const f = this.forward, vf = this.vel.dot(f), vl = this.vel.x * f.z - this.vel.z * f.x, sp = this.vel.length(); P.c[1] += vf * .035; P.c[2] += -vl * .03; P.p[2] += vf * .018; P.p[1] -= Math.min(.03, sp * .012) + Math.abs(Math.sin(T * 6)) * sp * .006; }
    // the more hurt, the more broken the stance: hunched, head hanging, one side sagging
    const worn = this.o.sagless ? 0 : smooth(.70, .08, this.hp / this.maxHp) * (this.helpless ? .3 : this.state === 'attack' || this.up ? .35 : 1); this.worn = damp(this.worn || 0, worn, 3, dt); if (this.worn > .01) { const k = this.worn, side = this.seed % 2 > 1 ? 1 : -1, gasp = Math.sin(T * 4.1) * k; P.c[1] += .30 * k + gasp * .035; P.c[2] += .16 * k * side; P.h[1] += .26 * k + gasp * .03; P.h[2] += .30 * k * side; P.p[1] -= .055 * k; P.p[0] += .03 * k * side; const lo = side > 0 ? P.R : P.L; if (this.state !== 'attack') { lo[1] -= .22 * k; lo[2] -= .05 * k; } }
    // flinch springs
    for (let i = 0; i < 4; i++) { const k = i < 2 ? 210 : 260, d = i < 2 ? 15 : 16; this.lv[i] += (-k * this.lean[i] - d * this.lv[i]) * dt; this.lean[i] = clamp(this.lean[i] + this.lv[i] * dt, -.7, .7); }
    P.c[1] += this.lean[0]; P.c[2] += this.lean[1]; P.h[1] += this.lean[2] + this.lean[0] * .5; P.h[0] += this.lean[3];
    const yaw = this.yaw + P.spin, s = this.scale;
    if (this.state === 'attack' && opp && dist < this.move.reach * 1.25 && !(opp.inv > 0) && !this.move.wide && !this.blow.edge && !this.blow.body && Math.abs(wrap(P.flip[0])) < .3) this.aim(opp, yaw);
    this.footwork(dt, yaw); this.rig.solve(P, this.pos.x, this.y, this.pos.z, yaw, s, this.feet, P.flip);
    if (this.arms) { if (this.state === 'attack' && this.landed && this.arms.max === 9 && P.wl[0] > .4) this.arms.max = Math.max(.35, (dist - .72 * s) / s); this.arms.pose(dt); } // a thrown edge stops where it struck
  }
  /** Bend the strike so the fist or foot really meets the body it is aimed at */
  aim(opp, yaw) { const m = this.blow, [a, b] = m.hit, mid = (a + b) / 2, w = smooth(a - .07, a + .02, this.t) * smooth(b + .14, b, this.t); if (w <= 0) return; const [bone, rest, rad] = AIM[m.aim], w3 = opp.rig.point(bone, rest), l = V().subVectors(w3, this.pos).setY(w3.y - this.y).divideScalar(this.scale), c = Math.cos(-yaw), s = Math.sin(-yaw), x = l.x * c + l.z * s, z = -l.x * s + l.z * c, len = Math.hypot(x, z) || 1, stop = rad * opp.scale / this.scale + (m.limb < 2 ? .085 : .06), k = Math.max(.1, len - stop) / len, y = l.y;
    const put = (k2, dx, dy) => { const t = this.P[k2]; t[0] = lerp(t[0], x * k + dx, w); t[1] = lerp(t[1], y + dy, w); t[2] = lerp(t[2], z * k, w); }; if (m.limb < 2) { put(m.limb ? 'R' : 'L', 0, m.special ? -.06 : 0); if (m.special) put('L', .09, .06); } else put(m.limb === 2 ? 'fL' : 'fR', 0, m.aim === 'leg' ? -.36 : -.06); }
  footGoal(i, out, lead = 0) { const f = this.P[i ? 'fR' : 'fL'], y = this.yaw + this.P.spin, c = Math.cos(y), s = Math.sin(y), k = this.scale; return out.set(this.pos.x + (f[0] * c + f[2] * s) * k + this.vel.x * lead + this.push.x * lead * .7, f[1] * k + this.y, this.pos.z + (-f[0] * s + f[2] * c) * k + this.vel.z * lead + this.push.z * lead * .7); }
  footwork(dt, yaw) {
    const P = this.P, goal = [V(), V()], err = [0, 0], g = [P.gL[0], P.gR[0]], sp = Math.hypot(this.vel.x + this.push.x, this.vel.z + this.push.z);
    for (const i of [0, 1]) { this.footGoal(i, goal[i], .10); err[i] = Math.hypot(goal[i].x - this.feet[i].plant.x, goal[i].z - this.feet[i].plant.z) + Math.abs(wrap(yaw + P[i ? 'aR' : 'aL'][0] - this.feet[i].pyaw)) * .16; }
    for (const i of [0, 1]) {
      const f = this.feet[i], o = this.feet[1 - i], ay = yaw + P[i ? 'aR' : 'aL'][0], ap = P[i ? 'aR' : 'aL'][1];
      if (f.step < 0 && g[i] < .3 && (err[i] > .13 && o.step < 0 && err[i] >= err[1 - i] - .02 || err[i] > .52) && g[1 - i] < .5) { f.step = 0; f.from.copy(f.plant); f.fyaw = f.pyaw; f.dur = clamp(.25 - sp * .028, .11, .25); f.lift = clamp(.035 + err[i] * .10, .04, .11); }
      let lift = 0; if (f.step >= 0) { f.step += dt / f.dur; const e = smooth(0, 1, f.step); f.plant.lerpVectors(f.from, goal[i], e); f.plant.y = 0; f.pyaw = f.fyaw + wrap(ay - f.fyaw) * e; lift = Math.sin(Math.min(1, f.step) * Math.PI) * f.lift; if (f.step >= 1) { f.step = -1; lift = 0; this.events.push({ k: 'step', foot: i, sp }); } }
      f.pos.copy(f.plant); f.pos.y = lift; f.yaw = f.pyaw; f.pitch = ap + lift * 2.4;
      if (g[i] > .001) { const free = this.footGoal(i, V()), e = smooth(0, 1, g[i]); f.pos.lerp(free, e); f.yaw += wrap(ay - f.yaw) * e; if (g[i] > .5) { f.plant.set(free.x, 0, free.z); f.pyaw = ay; f.step = -1; f.air = true; } } if (f.air && g[i] < .3) { f.air = false; if (!this.helpless) this.events.push({ k: 'step', foot: i, sp: 4 }); }
    }
  }
}
