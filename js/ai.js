// The enemies' decisions, the training dummy, and an autopilot that plays the hero for the title screen and for testing.
import { MOVES } from './moves.js';
const R = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0], P = p => Math.random() < p, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const threat = (o, dist) => o.state === 'attack' && o.t < o.move.hit[1] && dist < o.move.reach + (o.move.fly > 0 ? 2.8 : o.move.stepAt ? 1.8 : .9);
const reachOf = m => m.reach + (m.fly > 0 ? Math.min(2.2, m.fly * .3) : m.stepAt ? 1.3 : m.back ? -.2 : .30);
export const rateOf = f => { const m = f.move, r = f.t < m.hit[0] - .05 ? f.o.wind || 1 : f.o.speed || 1; return (m.vy || m.multi ? clamp(r, .85, 1.3) : r) * (f.t < m.hit[0] - .05 ? f.tempo || 1 : 1); };
/** The blow of o that comes next: when a multi-hit move is half done, its later hits still matter */
const nextHit = o => o.move.w.find(w => w.hit[1] > o.t) || o.move.w.at(-1);
const danger = m => m.heavy, fists = [['shoulder'], ['sweep', 'elbow'], ['shoulder', 'cross'], ['hammer']];
export class Brain {
  constructor(f) { this.f = f; this.reset(); }
  reset() { this.wait = R(.9, 1.4); this.plan = []; this.side = P(.5) ? 1 : -1; this.turn = R(1, 2); this.guard = 0; this.seen = 0; this.near = 1.9; this.mem = {}; delete this.parryAt; delete this.slipAt; this.riposte = 0; this.press = 0; this.felt = -1; this.habit = { block: .2, dodge: .2, jump: .1 }; this.judged = 0; this.bait = 0; this.arm = 0; }
  /** Pick what to do from here, leaning on how this player usually answers */
  choose(dist, foe) {
    const o = this.f.o, h = this.habit, S = this.f.school, A = o.combos; let best = null, bs = -9; for (let i = 0; i < 2 + Math.round(o.wit * 3); i++) { const c = pick(A), m = MOVES[c[0]], gap = dist - reachOf(m); let s = Math.random() * 1.2 - (gap > 0 ? gap * 1.2 : 0); if (m.dart && dist < 1.3) s -= 1.2; if (dist > 2.6 && (m.fly > 2 || m.stepAt || m.reach > 2.2)) s += .7; s += o.wit * (h.block * (m.heavy || m.bal > 28 ? 1.4 : -.2) + h.dodge * (m.multi || c.length > 2 ? .8 : 0) + h.jump * (m.launch ? 1.2 : m.low ? -1.2 : 0)); if (s > bs) { bs = s; best = c; } }
    const c = [...best]; if (o.wit > .5 && h.block > .5 && P(h.block * o.wit * .5) && c.length > 1) c[c.length - 1] = S.gK; return c; // make them open up
  }
  quick(dist) { const S = this.f.school, c = [[S.P[0], S.P[1], S.P[2]], [S.K[0]], [S.launch, S.aK[0]], [S.fly]].filter(c => reachOf(MOVES[c[0]]) > dist && !(MOVES[c[0]].dart && dist < 1.2)); return [...(c.length ? pick(c.slice(0, 2)) : [S.fly])]; }
  update(dt, foe) {
    const f = this.f, o = f.o, inp = { x: 0, z: 0, block: false }, dist = f.pos.distanceTo(foe.pos), rest = () => R(...o.rest) * (f.hp < f.maxHp * .4 ? .65 : 1) * (foe.winded ? .4 : 1); this.wait -= dt; this.turn -= dt; this.guard -= dt; this.bait -= dt;
    if (this.turn < 0) { this.turn = R(.8, 2.2); this.side = P(.25) ? 0 : -this.side || 1; const theirs = foe.school ? MOVES[foe.school.P[0]].reach : 1.3; this.near = R(1.55, 2.5) * (1 - o.wit) + (theirs + R(.35, .75)) * o.wit; if (P(o.wit * .35)) this.bait = R(.35, .55); } // stay just out of their reach
    // bosses change weapons as the fight goes against them
    if (o.arms?.length > 1 && this.arm < o.arms.length - 1 && f.hp / f.maxHp < 1 - (this.arm + 1) / o.arms.length && !f.busy && dist > 1.4) { this.arm++; f.equip(o.arms[this.arm]); o.combos = o.sets[this.arm]; f.swap(); this.plan = []; return inp; }
    if (f.arms?.id && !f.armed && !f.busy && !(f.dropped > 0) && dist > 1.3) { f.swap(); return inp; }
    if (f.dropped > 0) f.dropped -= dt;
    // what do they do when a blow is coming?
    if (f.state === 'attack' && f.id !== this.judged && f.t > f.move.hit[0] && dist < 3) { this.judged = f.id; const h = this.habit, s = foe.state === 'block' || foe.state === 'parry' ? 'block' : foe.state === 'dodge' ? 'dodge' : foe.up && foe.state !== 'air' ? 'jump' : ''; for (const k in h) h[k] += ((k === s ? 1 : 0) - h[k]) * .22; }
    // Attacking without a pause builds pressure. Blocking, dodging or stepping back lets it go. Too much, and they walk through your blows.
    if (foe.state === 'attack') { if (this.felt !== foe.id) { this.felt = foe.id; if (dist < (foe.armed ? 3.8 : 3) && !foe.move.special) this.press += (.55 + Math.min(20, foe.move.dmg) * .055) * (foe.moveName === this.last ? 1.4 : 1); this.last = foe.moveName; } } else this.press = Math.max(0, this.press - dt * (foe.state === 'block' || foe.state === 'dodge' ? 5 : foe.state === 'idle' ? 2.2 : 1));
    if (this.press >= o.nerve && foe.state === 'attack' && !foe.move.special && !foe.up && !f.up && dist < (f.armed ? 3 : 2.2) && (f.state === 'idle' || f.state === 'block' || f.state === 'hit' && f.stun < .7)) { this.press = 0; this.guard = 0; delete this.slipAt; delete this.parryAt; const S = f.school, s = f.armed ? [pick(dist > 1.9 ? [S.fly, S.K[0]] : [S.K[0], S.gK])] : [...pick(fists)]; f.surge(s.shift()); this.plan = s; this.wait = rest(); return inp; }
    // knocked down while you keep swinging: they come up with a charge
    if (f.helpless && f.state !== 'hit' && f.state !== 'air') { if (foe.state === 'attack' && !foe.move.special && this.waved !== foe.id && dist < 3) { this.waved = foe.id; this.rise = (this.rise || 0) + 1; } } else if (this.rise) { const n = this.rise; if (f.state === 'idle') { this.rise = 0; if (n > 1 && P(o.wit + .2) && dist < 2.8 && !foe.helpless) { this.press = 0; f.surge(f.armed ? dist > 1.7 ? f.school.fly : f.school.K[0] : pick(['shoulder', 'sweep'])); this.plan = []; this.wait = rest(); return inp; } } }
    // being beaten: the better ones flip out of it
    if ((f.state === 'hit' || f.state === 'air') && f.run >= o.escape && !(foe.state === 'attack' && foe.move.special) && (f.state === 'hit' || f.vy < 0)) { f.escape(); this.plan = []; this.wait = R(.1, .5) * (1.2 - o.wit); return inp; }
    if (threat(foe, dist) && this.seen !== foe.id) {
      this.seen = foe.id; const m = foe.move, used = this.mem[foe.moveName] = (this.mem[foe.moveName] || 0) + 1; for (const k in this.mem) this.mem[k] *= .93; // the same trick stops working
      if (!f.busy && m.special) { if (P(.35 * o.wit)) this.slipAt = m.hit[0] - .15; } // a secret art mostly gets its due
      else if (!f.busy) { const learn = Math.min(.35, Math.max(0, used - 1.5) * .10 * o.wit), a = o.parryP + learn * .3, b = a + o.dodgeP + learn * .6, c = Math.min(.93, b + o.guardP + learn * .5), p = Math.random(); if (p < a && !m.heavy) this.parryAt = m.hit[0] - .10; else if (p < b || m.heavy && P(o.wit * .5)) this.slipAt = m.hit[0] - .15; else if (p < c) this.guard = m.multi ? m.hit[1] - foe.t + .1 : R(.3, .6); }
    }
    if (this.parryAt !== undefined) { if (foe.state !== 'attack') delete this.parryAt; else if (foe.t > this.parryAt) { this.guard = .3; delete this.parryAt; } }
    // slip the blow at the last moment, then answer it
    if (this.slipAt !== undefined) { if (foe.state !== 'attack' || f.busy) delete this.slipAt; else if (foe.t >= this.slipAt) { delete this.slipAt; this.guard = 0; if (foe.move.wide || P(.4)) f.dodge(0, -1); else f.dodge(this.side || 1, 0); this.riposte = P(.35 + o.wit * .6) ? 1 : 0; return inp; } }
    if (this.riposte && !f.busy) { this.riposte = 0; if (!foe.helpless && foe.state !== 'air' && dist < 3.6) { this.plan = dist > 1.9 ? [f.school.fly] : this.quick(dist); this.wait = rest(); f.attack(this.plan.shift()); return inp; } }
    if (f.state === 'parry') this.wait = Math.min(this.wait, .05);
    // an opening: a missed blow, a broken stance, no breath left, drawing a weapon
    if (!f.busy && !foe.helpless && dist < (f.armed ? 3 : 2.4) && this.wait > .10 && (foe.state === 'attack' && foe.t > foe.move.hit[1] && !foe.landed || foe.state === 'hit' && foe.stun > .7 || foe.state === 'draw')) { if (this.eyed !== foe.id + foe.state) { this.eyed = foe.id + foe.state; if (P(o.wit)) { this.guard = 0; this.plan = this.quick(dist); this.wait = 0; } } }
    if (foe.winded && this.wait > .25 && P(o.wit * dt * 5)) this.wait = 0;
    inp.block = this.guard > 0; if (inp.block) return inp;
    if (this.plan.length && f.state === 'attack' && f.canChain()) { if (f.landed && foe.state !== 'block' || P(foe.state === 'block' ? .45 + this.habit.block * .3 : .35)) f.attack(this.plan.shift()); else { this.plan = []; if (foe.state === 'block' && P(o.wit * .45)) this.away = 1; } if (!this.plan.length) this.wait = rest(); return inp; }
    if (f.busy) { if (f.state !== 'attack') this.plan = []; return inp; }
    if (this.away) { this.away = 0; f.dodge(0, -1); return inp; } // hit, and be gone
    if (foe.state === 'air' && foe.y > .3 && dist < (f.armed ? 2.6 : 2) && o.juggle && foe.jug < o.juggle) { const S = f.school; this.plan = pick([[S.aK[0]], [S.aP], [S.aP, S.aE], [S.aK[0], S.aE]]).slice(); f.attack(this.plan.shift()); this.wait = rest(); return inp; }
    if (foe.helpless || foe.state === 'air') { const want = f.armed ? 2.4 : 1.9; inp.z = dist < want ? -.8 : dist > want + .6 ? .7 : 0; inp.x = this.side * .5; this.wait = Math.max(this.wait, .4 - o.wit * .34); return inp; }
    if (this.wait <= 0) { if (!this.plan.length) this.plan = this.choose(dist, foe); const m = MOVES[this.plan[0]]; if (m.dart && dist < 1.25 && !m.fly) { this.plan = [P(.5) ? f.school.gP : f.school.bP]; } if (dist < reachOf(MOVES[this.plan[0]]) * (o.wit > .6 ? .97 : 1)) { f.attack(this.plan.shift()); if (!this.plan.length) this.wait = rest(); } else inp.z = 1; return inp; }
    if (this.bait > 0) { inp.z = this.bait > .22 ? 1 : -1; return inp; } // step in, step out, let them swing at nothing
    inp.z = dist > this.near + .25 ? .8 : dist < this.near - .25 ? -.8 : 0; inp.x = this.side * .55; return inp;
  }
}
/** The training partner. kind: stand, block, slow (one clear attack at a time) */
export class Dummy {
  constructor(f, kind) { this.f = f; this.kind = kind; this.wait = 1.6; this.n = 0; this.plan = []; }
  update(dt, foe) {
    const f = this.f, inp = { x: 0, z: 0, block: false }, d = f.pos.distanceTo(foe.pos); if (f.arms?.id && !f.armed && !f.busy) f.swap(); if (this.kind === 'block') { inp.block = d < 4 && !f.busy; return inp; } if (this.kind !== 'slow' || f.busy) return inp;
    this.wait -= dt; if (foe.helpless || foe.state === 'air') this.wait = Math.max(this.wait, 1); if (this.wait > 0) return inp; const S = f.school, L = [S.P[0], S.K[0], S.P[1], S.K[1], S.gK, S.fly], k = L[this.n % L.length]; if (d < reachOf(MOVES[k])) { f.attack(k); f.tempo = .5; if (++this.n % 3 === 0) f.iron = true; /* every third blow glows red, to practise the dodge */ this.wait = 1.9; } else inp.z = 1; return inp;
  }
}
/** Plays the hero. skill 0..1. arm: 'fists', 'weapon' or 'both' */
export class Autopilot {
  constructor(f, skill = .8, arm = 'both') { this.f = f; this.skill = skill; this.arm = arm; this.id = 0; this.wait = .5; this.hold = 0; this.str = []; this.sw = R(3, 7); this.fool = 0; }
  strings() { const S = this.f.school, [a, b, c, e] = S.P; return [[a, b, c, e], [a, b, S.launch, S.aK[0], S.aE], [S.K[0], S.K[1]], [a, b, S.launch, S.aP, S.aE], [a, b], [S.K[0], S.K[1], S.K[2]], [a, S.K[1]]]; }
  update(dt, foe, slow) {
    const f = this.f, inp = { x: 0, z: 0, block: false }, d = f.pos.distanceTo(foe.pos), k = this.skill; this.wait -= dt; this.hold -= dt; this.sw -= dt; if (f.helpless) return inp;
    if (slow && !(f.state === 'attack' && f.countering)) { inp.press = d > 1.9 ? 'kick' : 'punch'; return inp; } // time is slow: answer
    if ((f.state === 'hit' || f.state === 'air') && f.run >= 4 && f.focus >= 30 && P(k * dt * 6)) { f.focus -= 30; f.escape(); return inp; }
    if (threat(foe, d) && foe.id !== this.id) {
      const h = nextHit(foe), lead = (h.hit[0] - foe.t) / rateOf(foe), hard = foe.move.heavy || foe.iron; if (lead < (hard ? .13 : .16)) { this.id = foe.id; if (P(k)) { if ((hard || P(.35 * k) && f.focus >= 30) && !f.winded) { if (!f.busy || f.state === 'attack' && f.t > f.blow.hit[1]) { this.str = []; if (foe.move.wide || foe.move.fly < 0) f.dodge(0, -1); else f.dodge(P(.5) ? 1 : -1, 0); } } else { this.str = []; this.hold = foe.move.multi ? foe.move.hit[1] - foe.t + .1 : .34; } } } }
    if (f.state === 'attack' && (foe.iron || foe.state === 'attack' && foe.move.heavy) && foe.t < foe.move.hit[0]) this.str = []; // they are coming through: stop hitting
    inp.block = this.hold > 0; if (inp.block) return inp;
    if (f.focus >= 100 && !f.busy && d < 1.9 && !foe.helpless && foe.state !== 'attack') { f.focus = 0; f.attack(f.school.special); return inp; }
    if (f.winded) { this.str = []; if (!f.busy) inp.z = d < 2.6 ? -1 : 0; return inp; }
    if (f.arms?.id && !f.busy && (this.arm === 'weapon' && !f.armed || this.arm === 'fists' && f.armed || this.arm === 'both' && this.sw < 0) && (d > 2.4 || foe.helpless)) { this.sw = R(5, 10); f.swap(); return inp; }
    if (this.str.length && f.state === 'attack' && f.canChain()) { const m = MOVES[this.str[0]]; if (f.landed && foe.state !== 'block' && !foe.iron && !(m.air && foe.state !== 'air')) f.attack(this.str.shift()); else this.str = []; return inp; } if (f.busy || foe.helpless) return inp;
    const range = Math.min(2.3, MOVES[f.school.P[0]].reach * .98 + .2); if (this.wait < 0 && d > range + .5 && d < range + 2 && foe.state !== 'attack' && P(.02)) { f.attack(f.school.fly); this.wait = R(.5, 1.2); return inp; }
    if (d > range) inp.z = 1; else if (this.wait < 0 && (foe.state !== 'attack' || foe.t > foe.move.hit[1])) { this.str = [...pick(this.strings())]; f.attack(this.str.shift()); this.wait = R(.35, 1.0); } else if (d < range - .5 && f.armed) inp.z = -.6; inp.x = .3; return inp;
  }
}
