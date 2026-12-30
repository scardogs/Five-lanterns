// The masters' decisions, plus an autopilot that plays the hero for the title screen and for testing.
import { MOVES } from './moves.js';
const R = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0];
const threat = (o, dist) => o.state === 'attack' && o.t < o.move.hit[1] && dist < o.move.reach + .9;
export class Brain {
  constructor(f) { this.f = f; this.reset(); }
  reset() { this.wait = R(1.2, 1.8); this.plan = []; this.side = Math.random() < .5 ? 1 : -1; this.turn = R(1, 2); this.guard = 0; this.seen = 0; this.near = 1.9; }
  update(dt, foe) {
    const f = this.f, o = f.o, inp = { x: 0, z: 0, block: false }, dist = f.pos.distanceTo(foe.pos); this.wait -= dt; this.turn -= dt; this.guard -= dt; if (this.turn < 0) { this.turn = R(.8, 2.2); this.side = Math.random() < .25 ? 0 : -this.side || 1; this.near = R(1.55, 2.3); }
    const hp = f.hp / f.maxHp, angry = hp < .4 ? .72 : 1;
    if (threat(foe, dist) && this.seen !== foe.id) { this.seen = foe.id; if (!f.busy) { const p = Math.random(), m = foe.move; if (p < o.parryP && !m.heavy) this.parryAt = m.hit[0] - .10; else if (p < o.parryP + o.dodgeP) f.dodge(Math.random() < .5 ? this.side || 1 : 0, -1); else if (p < o.parryP + o.dodgeP + o.guardP) this.guard = R(.35, .7); } }
    if (this.parryAt !== undefined) { if (foe.state !== 'attack') delete this.parryAt; else if (foe.t > this.parryAt) { this.guard = .3; delete this.parryAt; } }
    inp.block = this.guard > 0; if (inp.block) return inp;
    if (this.plan.length && f.state === 'attack' && f.canChain()) { if (f.landed || Math.random() < .6) f.attack(this.plan.shift()); else this.plan = []; if (!this.plan.length) this.wait = R(...o.rest) * angry; return inp; }
    if (f.busy) { if (f.state !== 'attack') this.plan = []; return inp; }
    if (foe.helpless) { inp.z = dist < 2.4 ? -.8 : 0; inp.x = this.side * .5; this.wait = Math.max(this.wait, .5); return inp; }
    if (this.wait <= 0) { if (!this.plan.length) this.plan = [...pick(o.combos)]; const m = MOVES[this.plan[0]], reach = m.reach + (m.stepAt ? 1.3 : .30); if (dist < reach) { f.attack(this.plan.shift()); if (!this.plan.length) this.wait = R(...o.rest) * angry; } else inp.z = 1; return inp; }
    inp.z = dist > this.near + .25 ? .8 : dist < this.near - .25 ? -.8 : 0; inp.x = this.side * .55; return inp;
  }
}
/** Plays the hero. skill 0..1 */
export class Autopilot {
  constructor(f, skill = .8) { this.f = f; this.skill = skill; this.id = 0; this.wait = .5; this.hold = 0; this.str = []; }
  update(dt, foe) {
    const f = this.f, inp = { x: 0, z: 0, block: false }, d = f.pos.distanceTo(foe.pos); this.wait -= dt; this.hold -= dt; if (f.helpless) return inp;
    if (threat(foe, d) && foe.id !== this.id) { const lead = (foe.move.hit[0] - foe.t) / (foe.t < foe.move.hit[0] - .05 ? foe.o.wind || 1 : 1); if (lead < .16) { this.id = foe.id; if (Math.random() < this.skill) { this.str = []; if (foe.move.heavy) { if (!f.busy) f.dodge(Math.random() < .5 ? 1 : -1, 0); } else this.hold = .34; } } }
    inp.block = this.hold > 0; if (inp.block) return inp;
    if (f.focus >= 100 && !f.busy && d < 1.9 && !foe.helpless && foe.state !== 'attack') { f.focus = 0; f.attack('dragon'); return inp; }
    if (this.str.length && f.state === 'attack' && f.canChain()) { f.attack(this.str.shift()); return inp; } if (f.busy || foe.helpless) return inp;
    if (d > 1.45) inp.z = 1; else if (this.wait < 0 && (foe.state !== 'attack' || foe.t > foe.move.hit[1])) { this.str = [...pick([['jab', 'cross', 'hook', 'palm'], ['jab', 'cross', 'round'], ['front', 'round', 'heel'], ['round']])]; f.attack(this.str.shift()); this.wait = R(.5, 1.3); } inp.x = .3; return inp;
  }
}
