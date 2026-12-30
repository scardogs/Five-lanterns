// The enemies' decisions, plus an autopilot that plays the hero for the title screen and for testing.
import { MOVES } from './moves.js';
const R = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0], P = p => Math.random() < p;
const threat = (o, dist) => o.state === 'attack' && o.t < o.move.hit[1] && dist < o.move.reach + (o.move.fly > 0 ? 2.8 : .9);
const reachOf = m => m.reach + (m.fly > 0 ? Math.min(2.2, m.fly * .3) : m.stepAt ? 1.3 : .30);
const rateOf = f => { const m = f.move, r = f.t < m.hit[0] - .05 ? f.o.wind || 1 : f.o.speed || 1; return (m.vy || m.multi ? Math.min(1.3, Math.max(.85, r)) : r) * (f.t < m.hit[0] - .05 ? f.tempo || 1 : 1); };
const SURGE = [['shoulder'], ['sweep', 'elbow'], ['shoulder', 'cross'], ['hammer']];
export class Brain {
  constructor(f) { this.f = f; this.reset(); }
  reset() { this.wait = R(.9, 1.4); this.plan = []; this.side = P(.5) ? 1 : -1; this.turn = R(1, 2); this.guard = 0; this.seen = 0; this.near = 1.9; this.mem = {}; delete this.parryAt; delete this.slipAt; this.riposte = 0; this.press = 0; this.felt = -1; }
  update(dt, foe) {
    const f = this.f, o = f.o, inp = { x: 0, z: 0, block: false }, dist = f.pos.distanceTo(foe.pos), rest = () => R(...o.rest) * (f.hp < f.maxHp * .4 ? .65 : 1); this.wait -= dt; this.turn -= dt; this.guard -= dt; if (this.turn < 0) { this.turn = R(.8, 2.2); this.side = P(.25) ? 0 : -this.side || 1; this.near = R(1.55, 2.5); }
    // Attacking without a pause builds pressure. Blocking, dodging or stepping back lets it go. Too much, and they walk through your blows.
    if (foe.state === 'attack') { if (this.felt !== foe.id) { this.felt = foe.id; if (dist < 3 && !foe.move.special) this.press += foe.moveName === this.last ? 1.4 : 1; this.last = foe.moveName; } } else this.press = Math.max(0, this.press - dt * (foe.state === 'block' || foe.state === 'dodge' ? 5 : foe.state === 'idle' ? 2.2 : 1));
    if (this.press >= o.nerve && foe.state === 'attack' && !foe.move.special && !foe.up && !f.up && dist < 2.2 && (f.state === 'idle' || f.state === 'block' || f.state === 'hit' && f.stun < .7)) { this.press = 0; this.guard = 0; delete this.slipAt; delete this.parryAt; const s = [...pick(SURGE)]; f.surge(s.shift()); this.plan = s; this.wait = rest(); return inp; }
    // being beaten: the better ones flip out of it
    if ((f.state === 'hit' || f.state === 'air') && f.run >= o.escape && !(foe.state === 'attack' && foe.move.special) && (f.state === 'hit' || f.vy < 0)) { f.escape(); this.plan = []; this.wait = R(.1, .5); return inp; }
    if (threat(foe, dist) && this.seen !== foe.id) {
      this.seen = foe.id; const m = foe.move, used = this.mem[foe.moveName] = (this.mem[foe.moveName] || 0) + 1; for (const k in this.mem) this.mem[k] *= .93; // the same trick stops working
      if (!f.busy && m.special) { if (P(.35 * o.wit)) this.slipAt = m.hit[0] - .15; } // a secret art mostly gets its due
      else if (!f.busy) { const learn = Math.min(.35, Math.max(0, used - 1.5) * .10 * o.wit), a = o.parryP + learn * .3, b = a + o.dodgeP + learn * .6, c = Math.min(.93, b + o.guardP + learn * .5), p = Math.random(); if (p < a && !m.heavy) this.parryAt = m.hit[0] - .10; else if (p < b || m.heavy && P(o.wit * .5)) this.slipAt = m.hit[0] - .15; else if (p < c) this.guard = m.multi ? m.hit[1] - foe.t + .1 : R(.3, .6); }
    }
    if (this.parryAt !== undefined) { if (foe.state !== 'attack') delete this.parryAt; else if (foe.t > this.parryAt) { this.guard = .3; delete this.parryAt; } }
    // slip the blow at the last moment, then answer it
    if (this.slipAt !== undefined) { if (foe.state !== 'attack' || f.busy) delete this.slipAt; else if (foe.t >= this.slipAt) { delete this.slipAt; this.guard = 0; if (foe.move.wide || P(.4)) f.dodge(0, -1); else f.dodge(this.side || 1, 0); this.riposte = P(.35 + o.wit * .6) ? 1 : 0; return inp; } }
    if (this.riposte && !f.busy) { this.riposte = 0; if (!foe.helpless && foe.state !== 'air' && dist < 3.4) { this.plan = [...pick(dist > 1.9 ? [['flykick'], ['cross', 'hook'], ['flykick']] : o.combos)]; this.wait = R(.4, .9); f.attack(this.plan.shift()); return inp; } }
    if (f.state === 'parry') this.wait = 0;
    // an opening: a missed blow, a broken stance
    if (!f.busy && !foe.helpless && dist < 2.3 && this.wait > .12 && (foe.state === 'attack' && foe.t > foe.move.hit[1] && !foe.landed || foe.state === 'hit' && foe.stun > .7)) { if (this.eyed !== foe.id) { this.eyed = foe.id; if (P(o.wit)) { this.wait = 0; this.guard = 0; } } }
    inp.block = this.guard > 0; if (inp.block) return inp;
    if (this.plan.length && f.state === 'attack' && f.canChain()) { if (f.landed || P(.45)) f.attack(this.plan.shift()); else this.plan = []; if (!this.plan.length) this.wait = rest(); return inp; }
    if (f.busy) { if (f.state !== 'attack') this.plan = []; return inp; }
    if (foe.state === 'air' && foe.y > .3 && dist < 2 && o.juggle && foe.jug < o.juggle) { this.plan = pick([['tornado'], ['shadow'], ['hail', 'axe'], ['tornado', 'axe']]).slice(); f.attack(this.plan.shift()); this.wait = rest(); return inp; }
    if (foe.helpless || foe.state === 'air') { inp.z = dist < 2.4 ? -.8 : 0; inp.x = this.side * .5; this.wait = Math.max(this.wait, .4 - o.wit * .3); return inp; }
    if (this.wait <= 0) { if (!this.plan.length) { const far = o.combos.filter(c => MOVES[c[0]].fly > 2 || MOVES[c[0]].stepAt); this.plan = [...pick(dist > 2.4 && far.length && P(.6) ? far : o.combos)]; } const m = MOVES[this.plan[0]]; if (dist < reachOf(m)) { f.attack(this.plan.shift()); if (!this.plan.length) this.wait = rest(); } else inp.z = 1; return inp; }
    inp.z = dist > this.near + .25 ? .8 : dist < this.near - .25 ? -.8 : 0; inp.x = this.side * .55; return inp;
  }
}
/** Plays the hero. skill 0..1 */
const STR = [['jab', 'cross', 'hook', 'palm'], ['jab', 'cross', 'rise', 'tornado', 'axe'], ['front', 'round', 'whirl'], ['chain', 'upper', 'shadow'], ['front', 'flash'], ['round', 'heel'], ['jab', 'chain', 'rise', 'hail', 'axe']];
export class Autopilot {
  constructor(f, skill = .8) { this.f = f; this.skill = skill; this.id = 0; this.wait = .5; this.hold = 0; this.str = []; }
  update(dt, foe) {
    const f = this.f, inp = { x: 0, z: 0, block: false }, d = f.pos.distanceTo(foe.pos); this.wait -= dt; this.hold -= dt; if (f.helpless) return inp;
    if ((f.state === 'hit' || f.state === 'air') && f.run >= 4 && f.focus >= 30 && P(this.skill * dt * 6)) { f.focus -= 30; f.escape(); return inp; }
    if (threat(foe, d) && foe.id !== this.id) { const lead = (foe.move.hit[0] - foe.t) / rateOf(foe); if (lead < .16) { this.id = foe.id; if (P(this.skill)) { if (foe.move.heavy && !f.winded) { if (!f.busy || f.state === 'attack' && f.t > f.move.hit[1]) { this.str = []; if (foe.move.wide) f.dodge(0, -1); else f.dodge(P(.5) ? 1 : -1, 0); } } else { this.str = []; this.hold = foe.move.multi ? foe.move.hit[1] - foe.t + .1 : .34; } } } }
    inp.block = this.hold > 0; if (inp.block) return inp;
    if (f.focus >= 100 && !f.busy && d < 1.9 && !foe.helpless && foe.state !== 'attack') { f.focus = 0; f.attack(f.o.special || 'dragon'); return inp; }
    if (f.winded) { this.str = []; if (!f.busy) inp.z = d < 2.4 ? -1 : 0; return inp; }
    if (this.str.length && f.state === 'attack' && f.canChain()) { if (f.landed) f.attack(this.str.shift()); else this.str = []; return inp; } if (f.busy || foe.helpless) return inp;
    if (this.wait < 0 && d > 2.2 && d < 3.8 && foe.state !== 'attack' && P(.03)) { f.attack('flykick'); this.wait = R(.5, 1.2); return inp; }
    if (d > 1.45) inp.z = 1; else if (this.wait < 0 && (foe.state !== 'attack' || foe.t > foe.move.hit[1])) { this.str = [...pick(STR)]; f.attack(this.str.shift()); this.wait = R(.35, 1.0); } inp.x = .3; return inp;
  }
}
