// What you gain on the way up: one upgrade after every boss, and from level 50 an element to fight with.
import * as THREE from 'three';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (x, a, b) => Math.max(a, Math.min(b, x)), P = p => Math.random() < p;
/** The level whose door opens onto the elements */
export const WAKE = 50;
export const KINDS = ['fire', 'water', 'lightning'];
/* id: [sign, name, highest rank, what one rank does, what r ranks add up to] */
export const UPS = {
  fist: ['拳', 'Stone fists', 10, 'Punches hurt 9% more.', r => `Punches +${r * 9}%`],
  kick: ['腿', 'Iron shins', 10, 'Kicks hurt 9% more.', r => `Kicks +${r * 9}%`],
  edge: ['刃', 'Keen edge', 10, 'Your weapon hurts 9% more.', r => `Weapon +${r * 9}%`],
  art: ['秘', 'Secret scroll', 8, 'Your secret art hurts 14% more.', r => `Secret art +${r * 14}%`],
  life: ['命', 'Long life', 10, '9% more health.', r => `Health +${r * 9}%`],
  skin: ['铁', 'Iron skin', 8, 'Hits hurt you 5% less.', r => `Hits taken -${Math.round((1 - .95 ** r) * 100)}%`],
  lung: ['气', 'Deep lungs', 8, '14% more stamina.', r => `Stamina +${r * 14}%`],
  rest: ['息', 'Quick breath', 8, 'Stamina comes back 15% faster.', r => `Recovery +${r * 15}%`],
  mind: ['心', 'Still mind', 8, 'Focus fills 14% faster.', r => `Focus +${r * 14}%`],
  crush: ['破', 'Breaker', 8, 'Your hits break balance 12% faster.', r => `Balance damage +${r * 12}%`],
  mend: ['雨', 'Healing rain', 5, 'Heal 9% more after every fight.', r => `Heal after fights +${r * 9}%`],
  ghost: ['影', 'Ghost step', 5, 'Perfect dodges cost 4 less Focus and time stays slow for longer.', r => `Slow time +${r * 10}%, cost -${r * 4}`],
  blood: ['血', 'Blood oath', 6, 'Heal 1.5% of the damage you deal.', r => `Heal ${(r * 1.5).toFixed(1).replace('.0', '')}% of damage`],
  wind: ['风', 'Fleet foot', 5, 'Move 6% faster and strike 2% faster.', r => `Moving +${r * 6}%, striking +${r * 2}%`],
  sky: ['空', 'Sky dancer', 6, 'Hits on an enemy in the air hurt 12% more.', r => `Air combos +${r * 12}%`],
  tiger: ['虎', 'Cornered tiger', 5, 'Below a third of your health, hit 14% harder.', r => `When badly hurt +${r * 14}%`],
  wall: ['盾', 'Open palm', 5, 'Perfect blocks are easier to time and heal you a little.', r => `Block timing +${r * 12}%, heal ${r}%`],
};
/* id: [sign, name, when first learned, what one rank does, what r ranks add up to, rank 5 gift, rank 8 gift] */
export const ELEMENT = {
  fire: ['火', 'Fire', 'Your hits set enemies alight, and they keep burning.', 'Burning hurts more.', r => `Burn +${burn(r) * 100 | 0}% of the hit`, 'Every eighth hit in a row sets off a blast.', 'Your secret art brings down a burning rock.'],
  water: ['水', 'Water', 'Your hits slow enemies down and heal you a little.', 'Stronger slowing and healing.', r => `Slow ${chill(r) * 100 | 0}%, heal ${(sip(r) * 100).toFixed(1)}% of damage`, 'Perfect dodges and blocks send out a wave.', 'Your secret art calls a great wave that heals you.'],
  lightning: ['雷', 'Lightning', 'Your hits can shock enemies, which hurts and freezes them for a moment.', 'Shocks come more often and hurt more.', r => `Shock ${zap(r) * 100 | 0}% of hits`, 'Throwing an enemy into the air calls down a bolt.', 'Your secret art brings three bolts from the sky.'],
};
const burn = r => .20 + .05 * r, chill = r => .10 + .022 * r, sip = r => .02 + .005 * r, zap = r => .16 + .024 * r;

export const fresh = () => ({ ups: {}, el: {}, use: null, n: 0, seed: Math.random() * 1e9 | 0 });
/** A run read back from a save. Older saves have no upgrades yet, and get to choose all they are owed. */
export function revive(s) { const r = fresh(); if (s?.run) for (const k of ['ups', 'el', 'use', 'n', 'seed']) if (s.run[k] !== undefined) r[k] = s.run[k]; return r; }
/** Upgrades still to choose on arriving at this level (0 to 99) */
export const owed = (run, level) => Math.max(0, level - run.n);
const waking = run => run.n === WAKE - 2;
/** The three on offer. The same run and place always offers the same three, so loading again does not change them. */
export function offer(run, bare) {
  if (waking(run)) return KINDS.map(k => ({ kind: k }));
  let s = run.seed + run.n * 7919 >>> 0; const rnd = () => { s = s + 0x6D2B79F5 >>> 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; rnd();
  const pool = Object.keys(UPS).filter(k => (run.ups[k] || 0) < UPS[k][2] && !(bare && k === 'edge')), out = [];
  if (run.use) { const open = KINDS.filter(k => (run.el[k] || 0) < 10); if (open.length) { const k = (run.el[run.use] || 0) < 10 && rnd() < .72 ? run.use : open[rnd() * open.length | 0]; out.push({ kind: k }); } }
  while (out.length < 3 && pool.length) out.push({ id: pool.splice(rnd() * pool.length | 0, 1)[0] }); return out;
}
/** Everything a card shows */
export function card(run, c) {
  if (c.kind) { const e = ELEMENT[c.kind], r = run.el[c.kind] || 0, n = r + 1, gift = n === 5 ? e[5] : n === 8 ? e[6] : ''; return { sign: e[0], name: e[1], line: r ? gift || e[3] : e[2], sum: e[4](n), rank: n, max: 10, isNew: !r, gift: !!gift, kind: c.kind }; }
  const u = UPS[c.id], r = (run.ups[c.id] || 0) + 1; return { sign: u[0], name: u[1], line: u[3], sum: u[4](r), rank: r, max: u[2], isNew: r === 1 };
}
export function take(run, c) { run.n++; if (c.kind) { run.el[c.kind] = (run.el[c.kind] || 0) + 1; if (run.el[c.kind] === 1) run.use = c.kind; } else run.ups[c.id] = (run.ups[c.id] || 0) + 1; }
/** A run as it might look at this level, for the training room */
export function sample(level, bare, kind) { const r = fresh(); r.seed = 7; while (r.n < level) { const o = offer(r, bare); take(r, o[r.n % o.length]); } r.use = kind || null; if (kind) r.el[kind] = Math.max(r.el[kind] || 0, 1, Math.round((level - 45) / 5)); return r; }
/** The numbers the fight uses */
export function stats(run) {
  const u = k => run?.ups[k] || 0; return { fist: 1 + .09 * u('fist'), kick: 1 + .09 * u('kick'), edge: 1 + .09 * u('edge'), art: 1 + .14 * u('art'), life: 1 + .09 * u('life'), tough: .95 ** u('skin'), thrift: 1 / (1 + .14 * u('lung')), breath: 1 + .15 * u('rest'), mind: 1 + .14 * u('mind'), crush: 1 + .12 * u('crush'), mend: .09 * u('mend'), slow: 1 + .10 * u('ghost'), cost: 4 * u('ghost'), leech: .015 * u('blood'), walk: 1 + .06 * u('wind'), speed: 1 + .02 * u('wind'), sky: 1 + .12 * u('sky'), tiger: 1 + .14 * u('tiger'), parry: 1 + .12 * u('wall'), palm: .01 * u('wall') };
}
export const NONE = stats(null);

/** The elements in a fight: burning, slowing, shocking, and the big moments. c: { G, hero, foe, fx, sound, shake } where hero, foe and fx are getters */
export class Magic {
  constructor(c) { this.c = c; this.jobs = []; }
  /** Which element fighter k uses, and how strongly */
  of(k) { const { G, foe } = this.c; if (k) return foe.o.element ? [foe.o.element, foe.o.rank] : [null, 0]; const r = G.run; return r?.use && r.el[r.use] ? [r.use, r.el[r.use]] : [null, 0]; }
  clear() { this.jobs.length = 0; for (const f of [this.c.hero, this.c.foe]) if (f) f.aff = null; this.c.fx?.clear(); }
  /** How fast a fighter's time runs */
  pace(f) { const a = f.aff; return a?.kind === 'water' && a.t > 0 ? 1 - a.slow * Math.min(1, a.t * 3) : 1; }
  hurt(d, n, dir) { // a hurt that is not a blow: it may finish an enemy, never you
    const { hero, G } = this.c; if (d.hp <= 0) return; if (d === hero || d.helpless) n = Math.min(n, d.hp - 1); if (n <= 0) return; d.hurt(n); if (d.hp <= 0) { d.ko(dir || V().subVectors(d.pos, hero.pos).setY(0).normalize(), { push: 3, dmg: 10 }); G.slow = 1.2; this.c.sound.play('boom'); }
  }
  /** A clean hit landed: a on d, at p. dealt is the health it took. first: the first blow of the move */
  struck(a, d, m, p, dir, dealt, first) {
    const { G, hero, fx, sound } = this.c, mine = a === hero, [kind, rank] = this.of(mine ? 0 : 1); if (!kind) return; const pw = clamp(m.dmg / 14, .4, 1.8) * (m.part ? .6 : 1); fx.hit(kind, p, dir, pw, rank); if (!m.part || P(.3)) sound.play(kind === 'lightning' ? 'zap' : kind, .35 + pw * .3);
    if (!mine) { const t = .35 + rank * .04; if (kind === 'fire') this.light(d, dealt * .22, rank); else if (kind === 'water') { d.sta = Math.max(0, d.sta - 5 * t * 2); d.staWait = Math.max(d.staWait, .4); d.aff = { kind, t: 1.2, T: 1.2, slow: 0 }; } else { d.focus = Math.max(0, d.focus - 14 * t); d.aff = { kind, t: .5, T: .5, slow: 0 }; } return; }
    if (kind === 'fire') this.light(d, dealt * burn(rank), rank);
    else if (kind === 'water') { d.aff = { kind, t: 2.6, T: 2.6, slow: chill(rank) }; hero.hp = Math.min(hero.maxHp, hero.hp + dealt * sip(rank)); }
    else if (P(zap(rank))) { d.aff = { kind, t: .7, T: .7, slow: 0 }; if (d.state === 'hit') d.stun = Math.min(.95, d.stun + .16 + .012 * rank); d.bal += 6; this.hurt(d, dealt * (.35 + .03 * rank), dir); fx.patch('lightning', d.pos.x, d.pos.z, .7, .35); }
    if (rank >= 5 && kind === 'fire' && G.combo % 8 === 0) this.later(.06, () => { fx.burst('fire', d.pos, 1.5); sound.play('boom', .7); this.c.shake(.6); this.hurt(d, 13 * (hero.o.power || 1)); });
    if (rank >= 5 && kind === 'lightning' && m.launch && !m.special && first) this.later(.10, () => this.strike(d, 13));
    if (rank >= 8 && m.special && first) { if (kind === 'fire') this.later(.5, () => { fx.bolt('fire', d.pos); this.later(.13, () => { sound.play('boom'); sound.play('fire', 1.4); this.c.shake(.8); this.hurt(d, 26 * (hero.o.power || 1)); }); }); else if (kind === 'water') { fx.burst('water', hero.pos, 3.4); sound.play('wave'); hero.hp = Math.min(hero.maxHp, hero.hp + hero.maxHp * .10); this.later(.25, () => this.hurt(d, 14 * (hero.o.power || 1))); } else for (const i of [0, 1, 2]) this.later(.25 + i * .22, () => this.strike(d, 9)); }
  }
  light(d, total, rank) { const o = d.aff?.kind === 'fire' && d.aff.t > 0 ? d.aff.dps * d.aff.t * .6 : 0; d.aff = { kind: 'fire', t: 3, T: 3, dps: Math.min((total + o) / 3, d.maxHp * .035), slow: 0 }; }
  strike(d, n) { const { fx, sound, hero } = this.c; fx.bolt('lightning', d.pos); sound.play('boltbig'); this.c.shake(.6); d.aff = { kind: 'lightning', t: .8, T: .8, slow: 0 }; this.hurt(d, n * (hero.o.power || 1)); }
  /** A perfect dodge or a perfect block */
  perfect() { const { hero, foe, fx, sound } = this.c, [kind, rank] = this.of(0); if (kind !== 'water' || rank < 5) return; fx.burst('water', hero.pos, 2.6); sound.play('wave', .8); const d = V().subVectors(foe.pos, hero.pos).setY(0), l = d.length(); if (l > 3.2 || foe.helpless) return; foe.push.addScaledVector(d.normalize(), 1.4); foe.bal += 18; foe.aff = { kind: 'water', t: 2.6, T: 2.6, slow: chill(rank) }; }
  later(t, f) { this.jobs.push({ t, f }); }
  update(dt) {
    const { hero, foe, fx } = this.c; if (this.jobs.length) { for (const j of this.jobs) j.t -= dt; const due = this.jobs.filter(j => j.t <= 0); if (due.length) { this.jobs = this.jobs.filter(j => j.t > 0); if (foe.hp > 0) for (const j of due) j.f(); } }
    [hero, foe].forEach((f, k) => { const [kind, rank] = this.of(k); fx.aura(k, f, f.state === 'ko' || !f.body.group.visible ? null : kind, rank); const a = f.aff; if (!a) return; a.t -= dt; if (a.t <= 0) { f.aff = null; return; } if (a.kind === 'fire' && a.dps && f.hp > 0) this.hurt(f, a.dps * dt); fx.afflict(k, f, a.kind, Math.min(1, a.t * 2.5) * (a.kind === 'water' ? .8 : 1)); });
  }
}
