// The game: rounds, input, camera, impacts and the frame loop.
import * as THREE from 'three';
import { bakeTextures } from './textures.js';
import { Temple } from './temple.js';
import { BLOOD } from './materials.js';
import { BloodFloor, Drops, Rain, Trails, Rings } from './effects.js';
import { Film } from './film.js';
import { Fighter, ARENA } from './fighter.js';
import { buildBody } from './body.js';
import { Outfit } from './cloth.js';
import { HEROES, FOES, LEVELS, TOTAL, opponent, growth } from './roster.js';
import { REACT, MOVES } from './moves.js';
import { Brain, Autopilot } from './ai.js';
import { Sound } from './audio.js';
import { B } from './rig.js';
import { U, MOON, clamp, lerp, smooth, damp } from './shared.js';

const $ = id => document.getElementById(id), store = { get(k) { try { return localStorage.getItem('fivelanterns.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('fivelanterns.' + k, v); } catch { } } };
const QUAL = { low: { px: .62, sh: 1024, lamp: 512, refl: .3, msaa: 0, max: 1, rain: .45, steps: 10, dof: false, blur: true }, medium: { px: .85, sh: 2048, lamp: 1024, refl: .5, msaa: 4, max: 1.25, rain: .75, steps: 16, dof: true, blur: true }, high: { px: 1, sh: 2048, lamp: 2048, refl: .6, msaa: 4, max: 1.75, rain: 1, steps: 24, dof: true, blur: true } };
let qn = QUAL[store.get('quality')] ? store.get('quality') : matchMedia('(pointer:coarse)').matches ? 'low' : 'high', Q = QUAL[qn], scale = 1;
let renderer; try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance', stencil: false }); } catch { $('loadmsg').textContent = 'This game needs WebGL 2, which this browser or device has switched off.'; throw new Error('WebGL unavailable'); }
renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, .12, 120), rcam = new THREE.PerspectiveCamera();
const moon = new THREE.DirectionalLight(0xffffff, 1); moon.castShadow = true; moon.position.copy(MOON).multiplyScalar(30); Object.assign(moon.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 60 }); moon.shadow.bias = -.0006; moon.shadow.normalBias = .02; moon.shadow.radius = 2;
const hall = new THREE.SpotLight(0xffffff, 1, 0, .80, .75, 2); hall.castShadow = true; hall.position.set(-1.6, 4.3, -11.2); hall.target.position.set(.4, .3, 1); hall.shadow.camera.near = .5; hall.shadow.camera.far = 32; hall.shadow.bias = -.0004; hall.shadow.normalBias = .02; hall.shadow.radius = 3; scene.add(moon, hall, hall.target);
const lamps = Array.from({ length: 7 }, () => { const l = new THREE.PointLight(0xffffff, 0, 0, 2); scene.add(l); return l; });
const film = new Film(renderer, moon), sound = new Sound(), refl = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), reflM = new THREE.Matrix4();
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let temple, floor, drops, rain, trails, rings, pm, envRT, ready = false, hero, foe, foes = [], heroes = [], brain, pilot, titlePilot;
const G = { mode: 'load', phase: '', pt: 0, stage: 0, time: 0, ts: 1, stop: 0, slow: 0, lit: [0, 0, 0, 0, 0], combo: 0, comboT: 0, bestCombo: 0, shake: 0, blood: store.get('blood') !== '0', best: +store.get('best') || 0, next: 6, bolt: 9, wounds: [], tips: 0, hi: clamp(+store.get('hero') || 0, 0, 4) };
const level = () => G.stage / 5 | 0, saved = () => { try { const s = JSON.parse(store.get('run')); return s && s.stage > 0 && s.stage < TOTAL ? s : null; } catch { return null; } };
sound.muted = store.get('sound') === '0';

async function boot() {
  const step = async (k, msg) => { $('bar').style.width = k * 100 + '%'; $('loadmsg').textContent = msg; await new Promise(r => setTimeout(r)); };
  await step(.05, 'Laying wet stone'); const tex = bakeTextures(renderer); floor = new BloodFloor(renderer);
  await step(.2, 'Raising the temple'); temple = new Temple(scene, tex, refl.texture, reflM); rain = new Rain(scene, temple.leafTex); drops = new Drops(scene, floor); trails = new Trails(scene); rings = new Rings(scene);
  for (let i = 0; i < 10; i++) { const mine = i < 5, o = mine ? { ...HEROES[i] } : FOES[i - 5]; await step(.35 + i * .055, mine ? `Calling ${o.name}` : `Waking ${LEVELS[0].foes[i - 5][0]}`); const f = new Fighter(o); f.skin0 = o.skin; f.body = buildBody(o, f.rig); f.outfit = new Outfit(o, f.rig, f.body.group); scene.add(f.body.group); f.vel3 = film.addActor(f.rig, f.body.skinned, f.body.dents); (mine ? heroes : foes).push(f); }
  pm = new THREE.PMREMGenerator(renderer); envRT = pm.fromScene(temple.env, 0, .1, 100); scene.environment = envRT.texture;
  await step(.9, 'Calling the rain'); setQuality(); setHero(G.hi); toTitle(); update(1 / 60); draw(1 / 60); await step(1, 'Ready'); ready = true;
}

// ---------- flow ----------
function setMode(m) { G.mode = m; document.body.dataset.mode = m; if (m === 'title') $('best').textContent = G.best ? `Fastest clear: ${fmt(G.best)}` : 'Fifty fights. No one has won them all yet.'; }
const fmt = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
let sayT; function say(s, sub = '', ms = 1900) { $('say').textContent = s; $('sub').textContent = sub; $('say').classList.add('on'); $('sub').classList.toggle('on', !!sub); clearTimeout(sayT); sayT = setTimeout(() => { $('say').classList.remove('on'); $('sub').classList.remove('on'); }, ms); }
let tipT; const tip = (s, ms = 4200) => { $('tip').textContent = s; $('tip').classList.add('on'); clearTimeout(tipT); tipT = setTimeout(() => $('tip').classList.remove('on'), ms); };
function setHero(i) { G.hi = i; heroes.forEach((f, k) => { f.body.group.visible = k === i; f.vel3.on = k === i; }); hero = heroes[i]; hero.tires = false; auto = null; grow(0); }
function grow(L) { const b = HEROES[G.hi], g = growth(L); hero.maxHp = b.hp * g.hp; hero.o.power = b.power * g.power; }
function pickFoe(n) { const o = opponent(n), i = o.body, c = LEVELS[n / 5 | 0].skin; foes.forEach((f, k) => { f.body.group.visible = k === i; f.vel3.on = k === i; }); foe = foes[i]; foe.o = o; foe.maxHp = o.hp; foe.scale = o.size; const k0 = foe.skin0, m = foe.body.skinned[0].material; c ? m.color.setRGB(...c.map((v, j) => v * (.75 + .5 * [.6, 1, .4, .2, .9][i]) / k0[j])) : m.color.setRGB(1, 1, 1); brain = new Brain(foe); foe.reset(0, -1.7, 0); foe.outfit.reset(); foe.body.clean(); $('foe').textContent = foe.o.name; G.wounds = []; }
function toTitle() { G.stage = 0; G.lit = [1, 1, 1, 1, 1]; floor.clear(); drops.clear(); trails.clear(); grow(6); pickFoe(24); hero.tires = false; hero.reset(0, 1.6, Math.PI); hero.outfit.reset(); hero.body.clean(); titlePilot = new Autopilot(hero, .9); G.phase = 'demo'; G.pt = 0; G.slow = 0; G.stop = 0; G.dodge = 0; G.w = 0; G.ts = 1; camCut = true; setMode('title'); }
function toSelect() { sound.start(); toTitle(); setMode('select'); pickHero(G.hi); }
function pickHero(i) {
  setHero((i + 5) % 5); store.set('hero', G.hi); const h = HEROES[G.hi], s = saved(); hero.reset(0, 0, Math.PI); hero.outfit.reset(); hero.body.clean(); G.phase = 'demo'; G.pt = 0; G.demo = 0; camCut = true; foe.body.group.visible = foe.vel3.on = false; foe.reset(0, -2.6, 0); trails.clear();
  $('hname').textContent = h.name; $('htitle').textContent = h.title; $('habout').textContent = h.about; $('hart').textContent = h.art; ['Power', 'Speed', 'Health'].forEach((n, k) => { const e = $('bar' + k); e.setAttribute('aria-label', `${n} ${h.bars[k]} of 5`); e.innerHTML = Array.from({ length: 5 }, (_, j) => `<i class="${j < h.bars[k] ? 'on' : ''}"></i>`).join(''); });
  document.querySelectorAll('[data-h]').forEach((b, k) => b.setAttribute('aria-pressed', k === G.hi)); $('cont').hidden = !s; if (s) $('cont').textContent = `Continue: level ${(s.stage / 5 | 0) + 1}, fight ${s.stage % 5 + 1}`; $('go').textContent = s ? 'Start from level 1' : 'Begin the climb'; $('go').classList.toggle('go', !s); $('cont').classList.toggle('go', !!s);
}
const DEMO = { kai: ['flykick', 'flash', 'tornado', 'dragon'], mei: ['phoenix', 'whirl', 'flykick', 'shadow'], bolo: ['quake', 'hammer', 'axe', 'flykick'], jin: ['venom', 'flykick', 'chain', 'upper'], po: ['typhoon', 'heel', 'flykick', 'tornado'] };
function demo(dt) { // the chosen fighter shows what they can do
  if (hero.state === 'idle') { const c = V(-hero.pos.x, 0, -hero.pos.z); if (c.length() < .3) c.copy(hero.forward); foe.pos.copy(hero.pos).add(c.setLength(2.5)); if (G.pt > .9) { hero.attack(DEMO[HEROES[G.hi].id][G.demo++ % 4]); G.pt = 0; } } else G.pt = 0;
  hero.update(dt, foe, { x: 0, z: 0 }); heard(hero);
}
function begin(i, fresh) { // meet opponent i
  if (fresh) { floor.clear(); G.time = 0; hero.maxHp = 0; G.bestCombo = 0; hero.hp = hero.maxHp; hero.focus = 0; hero.body.clean(); } const L0 = level(), first = i % 5 === 0; G.stage = i; G.lit = G.lit.map((_, k) => k < i % 5 ? 1 : 0); grow(level()); if (fresh || first && L0 !== level()) { hero.hp = hero.maxHp; hero.body.mend(1); floor.clear(); } G.first = first; const hp = hero.hp, fo = hero.focus; hero.tires = true; hero.reset(-1.5, 0, Math.PI / 2); hero.hp = hp; hero.focus = fo; hero.outfit.reset(); pickFoe(i); foe.reset(1.5, 0, -Math.PI / 2); foe.outfit.reset(); drops.clear(); trails.clear();
  for (const f of [hero, foe]) f.begin('show', REACT.salute, .2); G.phase = 'bow'; G.pt = 0; G.combo = 0; G.slow = 0; G.stop = 0; G.dodge = 0; G.w = 0; camCut = true; buffer = null; setMode('fight'); if (first) { say(`Level ${level() + 1}`, LEVELS[level()].name, 1500); sound.play('gong', .7); } else say(foe.o.name, foe.o.say, 1900); G.named = !first; lampIcons(); $('view').focus?.();
}
function startRun() { sound.start(); begin(0, true); }
function resume() { const s = saved(); if (!s) return startRun(); sound.start(); G.stage = s.stage; begin(s.stage, true); G.time = s.time || 0; }
function retry() {
  sound.start(); begin(G.stage, false); hero.hp = hero.maxHp; hero.body.clean(); }
function lampIcons() { $('lamps').innerHTML = G.lit.map((l, i) => `<i class="${l ? 'on' : i === G.stage % 5 ? 'now' : ''}"></i>`).join(''); $('level').textContent = `Level ${level() + 1} of 10`; $('you').textContent = hero.o.name; }
function endGame(won) {
  $('say').classList.remove('on'); $('sub').classList.remove('on'); $('tip').classList.remove('on');
  setMode('end'); const rec = won && !G.auto && (!G.best || G.time < G.best); if (rec) { G.best = G.time; store.set('best', G.time); } const beaten = won ? TOTAL : G.stage;
  $('endtitle').textContent = won ? 'Fifty lanterns burn' : 'The rain takes you'; $('endtext').textContent = won ? `${hero.o.name} beat all fifty. The temple is yours tonight.${rec ? ' That is your fastest clear.' : ''}` : `${foe.o.name} stopped you at level ${level() + 1}, fight ${G.stage % 5 + 1}. Your place is saved, so you can face ${foe.o.name} again.`; $('r1').textContent = fmt(G.time); $('r2').textContent = `${beaten} of ${TOTAL}`; $('r3').textContent = G.bestCombo; $('again').textContent = won ? 'Fight again from the gate' : `Face ${foe.o.name} again`; $('again').onclick = won ? startRun : retry; $('again').focus();
}
const pause = p => { if (p && G.mode === 'fight') { setMode('pause'); $('resume').focus(); } else if (!p && G.mode === 'pause') setMode('fight'); };

// ---------- input ----------
const keys = {}, touch = { x: 0, y: 0, block: false }; let buffer = null;
const press = a => { if (G.mode !== 'fight') return; if (G.phase === 'bow' && G.pt > .4) { G.pt = 9; G.named = true; } buffer = { a, t: .42 }; };
const KEY = { KeyJ: 'punch', KeyK: 'kick', KeyI: 'special', KeyU: 'special', Space: 'jump', ShiftLeft: 'dodge', ShiftRight: 'dodge' };
addEventListener('keydown', e => { if (e.target.matches?.('select')) return; if (G.mode === 'fight' && (e.code.startsWith('Arrow') || e.code === 'Space')) e.preventDefault(); keys[e.code] = true; if (e.repeat) return; if (KEY[e.code] && !(e.code === 'Space' && G.mode !== 'fight')) press(KEY[e.code]); if (e.code === 'Escape' || e.code === 'KeyP') { if ($('opts').classList.contains('open')) panel(false); else pause(G.mode === 'fight'); } if (e.code === 'KeyM') setSound(sound.muted); if (G.mode === 'select') { if (e.code === 'ArrowRight' || e.code === 'KeyD') pickHero(G.hi + 1); if (e.code === 'ArrowLeft' || e.code === 'KeyA') pickHero(G.hi + 4); if (e.code === 'Escape') toTitle(); } if (e.code === 'Enter' && ready && e.target === document.body) { if (G.mode === 'title') { e.preventDefault(); toSelect(); } else if (G.mode === 'select') saved() ? resume() : startRun(); } });
addEventListener('keyup', e => keys[e.code] = false); addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (!G.auto) pause(true); });
$('view').addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && G.mode === 'fight') press(e.button === 2 ? 'kick' : 'punch'); }); addEventListener('contextmenu', e => e.preventDefault());
if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch'); addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });
document.querySelectorAll('[data-a]').forEach(b => { const a = b.dataset.a; b.addEventListener('pointerdown', e => { e.preventDefault(); if (a === 'block') touch.block = true; else press(a); }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => { if (a === 'block') touch.block = false; }); });
{ const s = $('stick'), k = s.firstElementChild, mv = e => { const r = s.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } touch.x = x; touch.y = y; k.style.transform = `translate(${x * 40}px,${y * 40}px)`; }, off = () => { touch.x = touch.y = 0; k.style.transform = ''; }; s.addEventListener('pointerdown', e => { s.setPointerCapture(e.pointerId); mv(e); }); s.addEventListener('pointermove', e => { if (s.hasPointerCapture(e.pointerId)) mv(e); }); s.addEventListener('pointerup', off); s.addEventListener('pointercancel', off); }
const padWas = {};
function readInput() {
  let x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + touch.x, y = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - touch.y, block = !!(keys.KeyL || touch.block); const p = navigator.getGamepads?.()[0]; if (p) { if (Math.hypot(p.axes[0], p.axes[1]) > .25) { x = p.axes[0]; y = -p.axes[1]; } block ||= p.buttons[4]?.pressed || p.buttons[5]?.pressed; [[2, 'punch'], [3, 'kick'], [0, 'jump'], [1, 'dodge'], [7, 'special']].forEach(([i, a]) => { const d = p.buttons[i]?.pressed; if (d && !padWas[i]) press(a); padWas[i] = d; }); }
  const r = V(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize(), f = V(r.z, 0, -r.x), w = r.multiplyScalar(x).addScaledVector(f, y), h = hero.forward; return { x: w.x * h.z - w.z * h.x, z: w.dot(h), block };
}
const PUNCH = ['jab', 'cross', 'hook', 'palm'], KICK = ['front', 'round', 'whirl'];
/** Turn a button into a move, judging by where both fighters are and what came before */
function act(a, inp) {
  const h = hero, dist = h.pos.distanceTo(foe.pos), hit = h.state === 'attack' && h.t > h.blow.hit[0] && h.landed;
  if (h.state === 'air' || h.state === 'hit') { if ((a === 'jump' || a === 'dodge') && h.run >= 3 && h.focus >= 30) { h.focus -= 30; h.escape(); flash('Breakfall'); return true; } return false; }
  if (G.dodge > 0 && !h.up && (a === 'punch' || a === 'kick') && !(h.state === 'attack' && h.countering)) { h.combo = []; h.attack(a === 'kick' ? 'counterK' : 'counterP'); h.countering = true; brain.seen = h.id; brain.guard = 0; delete brain.slipAt; return true; } // the counter
  if (h.winded && a !== 'special') return false; // out of breath
  if (a === 'jump') { if (h.up ? !(h.jumps < (h.o.jumps || 1) && (h.state === 'jump' || hit)) : h.busy && !hit) return false; h.jump(inp.x, Math.abs(inp.x) + Math.abs(inp.z) < .2 && hit ? .5 : inp.z); return true; }
  if (a === 'dodge') { if (h.up || h.busy && !(h.state === 'attack' && h.t > h.blow.hit[1])) return false; h.dodge(inp.x, Math.abs(inp.x) + Math.abs(inp.z) < .2 ? -1 : inp.z); return true; }
  if (h.up && (h.state === 'jump' || h.state === 'attack' && h.t > h.move.next)) { // in the air
    if (a === 'special' || h.airN >= (h.o.airMax || 3)) return false; const n = h.airN, last = n === (h.o.airMax || 3) - 1; h.attack(a === 'kick' ? n === 0 && dist > 2 && foe.state !== 'air' ? 'flykick' : last ? 'axe' : n % 2 ? 'shadow' : 'tornado' : last ? 'axe' : 'hail'); return true;
  }
  if (!h.canChain() || h.up) return false; const guard = h.state === 'block', c = h.state === 'attack' ? h.combo : []; if (h.state !== 'attack') h.combo = [];
  if (a === 'special') { if (h.focus < 100) { tip('Focus is not full yet. Land hits and block at the last moment.', 1800); return true; } h.focus = 0; h.combo = []; h.attack(h.o.special); G.slow = Math.max(G.slow, .3); return true; }
  const kick = a === 'kick'; if (c.length >= 6 || c.at(-1) === (kick ? 'whirl' : 'palm')) return false; const np = c.filter(n => PUNCH.includes(n)).length, nk = c.filter(n => KICK.includes(n)).length;
  h.attack(foe.state === 'air' && foe.y > .35 && dist < 2.4 ? kick ? 'tornado' : 'hail' // follow them up
    : guard ? kick ? 'sweep' : 'chain' : inp.z < -.4 ? kick ? 'flash' : 'upper' : kick && dist > 2.0 && !c.length ? 'flykick'
    : kick ? np >= 2 ? 'rise' : KICK[Math.min(2, nk + (np ? 1 : 0))] : nk >= 2 ? 'chain' : nk ? 'upper' : PUNCH[Math.min(3, np)]); return true;
}
const flash = s => { const e = $('style'); e.textContent = s; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); };

// ---------- impacts ----------
const tmp = V();
/** Something heavy meets the stone */
function shock(p, R = 2.4) { rings.add(p.x, p.z, R, .6, [.6, .46, .34]); rings.add(p.x, p.z, R * .6, .4); sound.play('boom'); sound.play('fall'); G.shake = Math.max(G.shake, .7); film.punch.value = Math.max(film.punch.value, .6); for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283; drops.burst(V(p.x + Math.cos(a) * .4, .03, p.z + Math.sin(a) * .4), V(Math.cos(a), .7, Math.sin(a)), 4, 0, { speed: 4, size: .009, spread: .3, up: 1.5 }); } }
const SLOWCOST = 30;
/** A dodge pressed just before a blow lands slows the world and opens a counter. Dodging over and over does not count. */
function evaded() {
  if (G.mode !== 'fight' || G.phase !== 'fight' || foe.state !== 'attack' || G.dodge > 0 || hero.up || hero.state !== 'dodge' && hero.state !== 'idle' || hero.clock - hero.dodgedAt > .45 || !(hero.dodgeGap > .55)) return false; const hard = G.stage / (TOTAL - 1);
  const d = V().subVectors(hero.pos, foe.pos).setY(0), l = d.length(); if (foe.forward.dot(d.normalize()) < .3 || !foe.move.w.some(w => foe.t >= w.hit[0] - .02 && foe.t <= w.hit[1] && l < w.reach + 1.15)) return false;
  const early = hero.clock - hero.dodgedAt > lerp(.19, .12, hard); hero.dodgeGap = 0; if (early) return false; // safe, but not perfect
  if (hero.focus < SLOWCOST) { hero.focus = Math.min(100, hero.focus + 10); flash('Good dodge'); if ((G.taughtCost = (G.taughtCost || 0) + 1) < 4) tip(`Slow motion needs ${SLOWCOST} Focus.`, 1600); return false; }
  hero.focus -= SLOWCOST; hero.sta = Math.min(100, hero.sta + 18); G.dodge = lerp(1.0, .7, hard); G.slow = 0; foe.o.feint = Math.min(.8, foe.o.feint + .12); // they learn to vary their timing
  hero.countering = false; brain.plan = []; brain.riposte = 0; delete brain.slipAt; delete brain.parryAt; brain.guard = 0; sound.play('slow'); flash('Perfect dodge'); rings.add(hero.pos.x, hero.pos.z, 2.6, .5, [.35, .5, .8]); if ((G.taughtDodge = (G.taughtDodge || 0) + 1) < 5) tip('Hit back now: punch or kick.', 1500); return true;
}
function contact(a, d) {
  if (a.state !== 'attack') return; const W = a.move.w; while (a.hitN < W.length && a.t > W[a.hitN].hit[1] + .01) a.hitN++; if (a.hitN >= W.length) return; const m = W[a.hitN]; if (a.t < m.hit[0]) return;
  const to = V().subVectors(d.pos, a.pos).setY(0), dist = to.length(), dy = d.y - a.y; if (m.wide && !a.quaked) { a.quaked = true; shock(a.pos, 4.2); } if (dist > m.reach + .12 || (m.wide ? d.y > .5 && d.state !== 'air' : a.forward.dot(to.normalize()) < .45 || dy > 1.15 || dy < -1.05 || m.low && d.y > .28)) return;
  if (d.inv > 0) { if (!a.slipped) { a.slipped = true; if (d === hero && G.mode === 'fight') { if (!(G.dodge > 0)) evaded(); } } return; } if (d.helpless) return;
  const first = !a.landed; a.landed = true; a.hitN++; if (m.wide) to.setY(0).normalize(); const p = a.rig.tip[m.limb].clone(), dir = to.clone(), r = d.receive(a, m), pw = clamp(m.dmg / 16, m.part ? .26 : .4, 1.9); if (r === 'miss') return;
  if (m.side) { const f = a.forward; dir.addScaledVector(V(f.z, 0, -f.x), m.side * -.9).normalize(); }
  if (r === 'parry') { G.stop = .09; G.slow = Math.max(G.slow, .22); G.shake = Math.max(G.shake, .25); sound.play('parry'); drops.burst(p, dir.multiplyScalar(-1), 26, 0, { speed: 3.4, size: .007 }); if (d === hero) { hero.sta = Math.min(100, hero.sta + 15); tip('Perfect block. Hit back now.', 1300); } return; }
  if (r === 'block') { G.stop = .04; G.shake = Math.max(G.shake, .18 * pw); sound.play('block'); drops.burst(p, dir.multiplyScalar(-.6), 18, 0, { speed: 2.6, size: .007 }); drops.burst(p, dir, 2, 3, { speed: .7, size: .06, life: .5 }); return; }
  a.owe = 0; const ko = d.hp <= 0; G.stop = ko ? .16 : m.part && m.dmg < 8 ? .022 : .045 + .045 * pw; if (a === hero && m.name && first) flash(m.name); if (a === hero && !ko && (m.launch && !m.part || a.moveName === 'flykick')) G.slow = Math.max(G.slow, .22); if (a === hero && a.countering) { G.dodge = 0; G.w = 0; G.stop = .13; G.slow = Math.max(G.slow, .42); film.punch.value = 1.2; G.shake = Math.max(G.shake, .8); } if (pw > 1) rings.add(d.pos.x, d.pos.z, 1.2 + pw * .5, .45); G.shake = Math.max(G.shake, .30 * pw + (ko ? .5 : 0)); film.punch.value = Math.max(film.punch.value, pw * .5); sound.play(m.special ? 'boom' : 'hit', .6 + pw * .4); if (ko) { G.slow = 1.5; sound.play('boom'); }
  drops.burst(p, dir, 16 * pw | 0, 0, { speed: 3.2, size: .008, spread: 1 }); drops.burst(p, dir, 2, 3, { speed: 1, size: .07, life: .5 });
  const bone = m.aim === 'head' ? B.head : m.aim === 'leg' ? B.kn + 5 : m.aim === 'belly' ? B.spine : B.chest, q = d.rig.q[bone].clone().invert(), l = p.clone().sub(d.rig.p[bone]).applyQuaternion(q).divideScalar(d.scale).add(d.rig.r[bone]), c = d.rig.r[bone].clone(); if (bone === B.head) c.y = 1.668; const n = l.clone().sub(c); n.setLength(bone === B.head ? .122 : .046); if (bone !== B.head) n.y = l.y - c.y > .15 ? .15 : l.y - c.y; const rp = c.add(n);
  { const w = dir.clone().applyQuaternion(q).normalize(), hd = bone === B.head, sm = m.part ? .55 : 1, k = (.011 + .20 * Math.min(.16, m.dmg * (a.o.power || 1) / d.maxHp)) * sm * (ko ? 1.7 : 1); const j = V(Math.random() - .5, Math.random() - .5, Math.random() - .5);
    if (hd) { const o = V(0, 1.668, -.002), u = rp.clone().sub(o).normalize().addScaledVector(j, 1.5).normalize(); d.body.dent(u.clone().multiplyScalar(.12).add(o), w, .066 + Math.min(.03, k), k * 1.15, .046); // caved in where it was hit
      d.body.dent(o, w, .19, k * .45, .034); // knocked out of round
      if (Math.random() < .6) { const v = V(u.y - u.z, u.z - u.x, u.x - u.y).normalize().multiplyScalar(Math.random() < .5 ? .75 : -.75).add(u).normalize(); d.body.dent(v.clone().multiplyScalar(.12).add(o), v, .05, k * 2.2, .075); } } // and swollen beside it
    else d.body.dent(rp.clone().addScaledVector(j, .07), w, .060, k * .72, .030);
    if (!hd && m.dmg > 10) d.body.dent(d.rig.r[bone], w, .17, k * .7, .040); } // a heavy blow bends the whole trunk or leg
  if (G.blood) { const big = ko ? 2.4 : pw; drops.burst(p, dir, 190 * big | 0, 1, { speed: 3.2 + pw * 1.7, size: .0058, spread: .62, up: 1.7 }); drops.burst(p, V(dir.x * .5, .75, dir.z * .5), 46 * big | 0, 1, { speed: 2.9, size: .0092, spread: .5 }); drops.burst(p, dir, 16 * big | 0, 2, { speed: 2.2, size: .080, spread: .55, up: .4, life: .7 }); sound.play('blood', Math.min(1.4, big));
    d.body.stain(rp, .055 + .045 * pw); d.body.stain(rp.clone().add(V((Math.random() - .5) * .1, -.09 - Math.random() * .12, .01)), .022 + .022 * pw); if (Math.random() < .5 * pw) a.body.stain(a.rig.r[m.limb < 2 ? B.ha + m.limb * 5 : B.ft + (m.limb - 2) * 5].clone().add(V(0, -.04, .03)), .06);
    G.wounds.push({ f: d, bone, p: rp, t: ko ? 3.2 : .35 + pw * .5, rate: ko ? 200 : 90 * pw }); }
  if (a === hero) { hero.focus = Math.min(100, hero.focus + (m.special ? 0 : m.dmg * .95)); G.combo++; G.comboT = 1.7; G.bestCombo = Math.max(G.bestCombo, G.combo); } else hero.focus = Math.min(100, hero.focus + m.dmg * .5);
}
function bleed(dt) { for (const w of G.wounds) { w.t -= dt; let n = w.rate * dt; n = (n | 0) + (Math.random() < n % 1 ? 1 : 0); w.f.rig.point(w.bone, w.p, tmp); for (let i = 0; i < n; i++) drops.add(tmp.x, tmp.y, tmp.z, (Math.random() - .5) * .9, Math.random() * 1.1, (Math.random() - .5) * .9, .005 + Math.random() * .006, 1, 2); if (w.f.state === 'ko' && w.f.t > .7 && Math.random() < dt * 12) floor.splat(tmp.x + (Math.random() - .5) * .22, tmp.z + (Math.random() - .5) * .22, .12 + Math.random() * .2, .6); } G.wounds = G.wounds.filter(w => w.t > 0); }
function heard(f) { for (const e of f.events) { if (e.k === 'step') { const p = f.feet[e.foot].plant, v = clamp(e.sp * .22, .25, 1); sound.play('step', v); drops.burst(V(p.x, .015, p.z), V(0, .7, 0), 5 + 9 * v | 0, 0, { speed: 1.0 + v, size: .0055, spread: 1, up: .5 }); } else if (e.k === 'effort') sound.play('whoosh', e.heavy ? 1.3 : .8); else if (e.k === 'leap') { sound.play('whoosh', 1); sound.play('step', .7); if (f.y < .2) { rings.add(f.pos.x, f.pos.z, .9, .4); drops.burst(V(f.pos.x, .02, f.pos.z), V(0, .8, 0), 26, 0, { speed: 2, size: .007, spread: 1.1 }); } } else if (e.k === 'land') { if (e.slam) { shock(f.pos, 2.2); if (G.blood) for (let i = 0; i < 5; i++) floor.splat(f.pos.x + (Math.random() - .5) * .8, f.pos.z + (Math.random() - .5) * .8, .1 + Math.random() * .2, .7); } else { sound.play('step', 1); rings.add(f.pos.x, f.pos.z, .6 + e.hard * .1, .4); drops.burst(V(f.pos.x, .02, f.pos.z), V(0, .6, 0), 12 + e.hard * 4 | 0, 0, { speed: 1.4 + e.hard * .2, size: .007, spread: 1.2 }); } } else if (e.k === 'dodge' || e.k === 'charge') sound.play(e.k); else if (e.k === 'winded') { sound.play('winded'); flash('Out of breath'); if ((G.taughtSta = (G.taughtSta || 0) + 1) < 4) tip('Out of stamina. Missed and blocked attacks tire you out.', 1600); } else if (e.k === 'surge') { G.shake = Math.max(G.shake, .4); rings.add(f.pos.x, f.pos.z, 1.8, .45, [.9, .12, .04]); if (G.mode === 'fight' && (G.taughtSurge = (G.taughtSurge || 0) + 1) < 5) tip('They push through your hits. Stop and dodge.', 1500); } else if (e.k === 'broken') { sound.play('boom', .6); if (G.mode === 'fight') tip(f === hero ? 'Your balance broke.' : 'Balance broken. Hit hard now.', 1400); } } f.events.length = 0; if (f.helpless && !f.thud && !f.up && f.t > .38) { f.thud = true; sound.play('fall'); G.shake = Math.max(G.shake, .3); drops.burst(V(f.pos.x, .02, f.pos.z), V(0, .8, 0), 46, 0, { speed: 2.4, size: .008, spread: 1.1 }); } if (!f.helpless) f.thud = false; if (f.state !== 'attack') f.slipped = f.quaked = f.countering = false; }
function streaks(dt) { // water flung off whatever is striking
  [hero, foe].forEach((f, k) => { if (f.state !== 'attack') return; const m = f.move, end = m.w.at(-1).hit[1]; if (f.t < m.hit[0] - .10 || f.t > end + .06) return; const c = m.special ? k ? [1.6, .25, .12] : [1.7, .95, .35] : k ? [.75, .55, .50] : [.62, .78, 1.0], n = m.multi ? [...new Set(m.w.map(w => w.limb))] : [f.blow.limb]; for (const l of n) trails.push(k * 4 + l, f.rig.tip[l], m.special ? 1 : m.dmg > 9 ? .75 : .5, c); }); trails.update(dt, camera); rings.update(dt);
}

// ---------- one step of the game ----------
let auto = null, glint = 0;
function update(raw) {
  if (G.dodge > 0) { G.dodge -= raw; hero.inv = Math.max(hero.inv, .12); if (hero.state === 'attack' && hero.countering && hero.t < hero.move.hit[1]) G.dodge = Math.max(G.dodge, .05); } G.w = damp(G.w || 0, G.dodge > 0 ? 1 : 0, G.dodge > 0 ? 26 : 9, raw);
  G.slow = Math.max(0, G.slow - raw); G.stop = Math.max(0, G.stop - raw); const dt = raw * (G.stop > 0 ? .04 : G.slow > 0 ? .30 : lerp(1, .13, G.w)), hdt = G.stop > 0 || G.slow > 0 ? dt : raw * lerp(1, hero.state === 'attack' ? .62 : .42, G.w); G.dt = dt; const T = U.time.value += dt; if (G.mode === 'select') { G.pt += raw; demo(dt); } U.wind.value = .5 + .5 * Math.sin(T * .31) + .35 * Math.sin(T * .83);
  if (G.mode === 'fight' || G.mode === 'title') { G.pt += raw; let a = { x: 0, z: 0, block: false }, b = a;
    if (G.mode === 'title') { a = titlePilot.update(dt, foe); b = brain.update(dt, hero); hero.hp = Math.max(hero.hp, 90); foe.hp = Math.max(foe.hp, 90); hero.focus = Math.min(100, hero.focus + dt * 6); }
    else if (G.phase === 'bow') { if (!G.named && G.pt > 1.6) { G.named = true; say(foe.o.name, foe.o.say, 1700); } if (G.pt > (G.first ? 3.7 : 2.1)) { G.phase = 'fight'; hero.idle(.25); foe.idle(.25); say('Fight', '', 750); sound.play('gong'); if (!G.stage && !G.auto && !G.taught) { G.taught = true; lesson(); } } }
    else if (G.phase === 'fight') { G.time += raw; if (G.auto) a = (auto ||= new Autopilot(hero, G.auto)).update(dt, foe); else { a = readInput(); if (buffer) { buffer.t -= raw; if (act(buffer.a, a) || buffer.t < 0) buffer = null; } } b = brain.update(dt, hero);
      if (foe.hp <= 0) { G.phase = 'won'; G.pt = 0; if (!G.auto) store.set('run', G.stage + 1 < TOTAL ? JSON.stringify({ stage: G.stage + 1, time: G.time }) : ''); } else if (hero.hp <= 0) { G.phase = 'lost'; G.pt = 0; sound.play('low'); } }
    else if (G.phase === 'won') { const i5 = G.stage % 5; if (G.pt > 1.7 && !G.lit[i5] && !hero.up) { G.lit[i5] = 1; sound.play('light'); lampIcons(); say(i5 < 4 ? ['The first lantern burns', 'Two lanterns burn', 'Three lanterns burn', 'Four lanterns burn'][i5] : `Level ${level() + 1} cleared`, i5 < 4 ? 'You catch your breath.' : G.stage < TOTAL - 1 ? 'You grow stronger. So do they.' : '', 2200); hero.begin('show', REACT.victory, .3); hero.hp = Math.min(hero.maxHp, hero.hp + hero.maxHp * .45); hero.body.mend(.55); } if (G.pt > (i5 < 4 ? 3.9 : 5)) { if (G.stage < TOTAL - 1) begin(G.stage + 1, false); else endGame(true); } }
    else if (G.phase === 'lost' && G.pt > 2.6) endGame(false);
    hero.update(hdt, foe, a); foe.update(dt, hero, b); { const d = V().subVectors(foe.pos, hero.pos).setY(0), l = d.length() || .01, min = hero.helpless || foe.helpless ? .35 : .66; if (l < min && Math.abs(hero.y - foe.y) < .95) { d.multiplyScalar((min - l) / l * .5); hero.pos.sub(d); foe.pos.add(d); } }
    contact(hero, foe); contact(foe, hero); evaded(); heard(hero); heard(foe); G.comboT -= dt; if (G.comboT < 0) G.combo = 0;
    if (foe.state === 'attack' && foe.move.heavy && foe.t < foe.move.hit[0] && G.mode === 'fight') { if (glint !== foe.id) { glint = foe.id; if (G.tips < 4) { G.tips++; tip('Red glow: you cannot block this. Dodge it.', 1600); } } }
  } else if (G.mode === 'end') { hero.update(dt, foe, { x: 0, z: 0 }); foe.update(dt, hero, { x: 0, z: 0 }); heard(hero); heard(foe); }
  for (const f of [hero, foe]) { if (f.outfit.stale && dt > .005) { f.outfit.stale = false; f.outfit.settle(); } f.outfit.update(f === hero ? hdt : dt, .8 + U.wind.value * 1.6); f.body.wash(dt); f.body.settle(f === hero ? hdt : dt); } if (G.blood) bleed(dt); drops.update(dt); streaks(dt);
  // lightning
  G.bolt -= raw; if (G.bolt < 0) { G.bolt = 11 + Math.random() * 15; G.fl = 1; const d = 500 + Math.random() * 1300; setTimeout(() => sound.play('thunder', 1 - d / 2600), d); } G.fl = Math.max(0, (G.fl || 0) - raw * 1.7); const fl = G.fl > 0 ? G.fl ** 2 * (.55 + .45 * Math.sin(T * 71) * Math.sin(T * 43)) : 0; U.flash.value = calm ? fl * .12 : fl;
  sound.music(G.mode === 'fight' && G.phase === 'fight' ? .55 + .45 * (1 - Math.min(hero.hp / hero.maxHp, foe.hp / foe.maxHp)) : 0); if (G.mode === 'fight' && hero.hp < hero.maxHp * .28 && hero.hp > 0) { G.beat = (G.beat || 0) - raw; if (G.beat < 0) { G.beat = 1; sound.play('heart'); } }
  temple.big.forEach(l => { const want = l.i < 5 ? G.lit[l.i] : .55; l.w = damp(l.w, want, want > l.w ? 1.6 : 4, raw); }); temple.update(dt, T, U.wind.value);
  G.shake *= Math.exp(-6 * raw); film.punch.value *= Math.exp(-9 * raw); moveCamera(raw);
}
const lesson = () => { const t = document.body.classList.contains('touch'); (t ? ['Tap Kick from far away for a flying kick.', 'Tap Jump, then Kick. Keep tapping for an air combo.', 'Punch, Punch, Kick throws them into the air. Keep hitting.', 'Hold Block. Block just before a hit lands to knock them open.', 'With some Focus, tap Dodge right before a hit lands. Time slows, so hit back.'] : ['Press K from far away for a flying kick.', 'Space jumps. Press K in the air, again and again.', 'J, J, K throws them into the air. Keep hitting.', 'Hold L to block. Block just before a hit lands to knock them open.', 'With some Focus, press Shift right before a hit lands. Time slows, so hit back.', 'When Focus fills, press I for your secret art.']).forEach((x, i) => setTimeout(() => G.mode === 'fight' && !G.stage && tip(x, 4300), 500 + i * 5200)); };

// ---------- camera ----------
let camCut = true, camA = 0, camD = 4, side = 1; const camM = V(), camY = { v: 1.2 };
function moveCamera(dt) {
  const mid = hero.pos.clone().add(foe.pos).multiplyScalar(.5), d = V().subVectors(foe.pos, hero.pos).setY(0), gap = d.length(), ax = Math.atan2(d.x, d.z), title = G.mode === 'title' || G.mode === 'load' || G.mode === 'select', end = G.mode === 'end', T = U.time.value; let a, D, y = 1.12, look = .98, fov = 34;
  if (G.mode === 'select') mid.copy(hero.pos);
  if (title) { a = Math.PI * .5 - .95 + Math.sin(T * .10) * .42; a = Math.sin(T * .09) * .5 + .15; D = 5.2; y = .85; look = 1.12; if (G.mode === 'select') { D = 5.4; a = Math.sin(T * .22) * .6; y = 1.0; if (camera.aspect < .8) { D = 3.5; fov = 60; look = -.75; } } } else if (end) { a = ax - side * 1.1 + Math.sin(T * .1) * .15; D = 4.6; y = .75; } else { const o = [1, -1].map(s => ax - Math.PI - s * -1.92); const near = s => Math.abs(Math.atan2(Math.sin(camA - s), Math.cos(camA - s))); if (camCut) side = 0; const pick = side === 0 ? 0 : near(o[0]) < near(o[1]) ? 0 : 1; side = pick ? -1 : 1; a = o[pick]; D = 3.35 + Math.max(0, gap - .8) * .95; if (G.phase === 'bow') { D = 4.1 - G.pt * .2; y = .8; } if (G.phase === 'won' && G.pt < 2.2) { D = 3.5 + gap * .75; y = .7; look = .85; a += G.pt * .12; } if (G.phase === 'won' && G.pt > 2.2) { D = 5.4 + gap * .5; y = 1.1; look = 1.35; } if (G.phase === 'lost') { D = 3.4 + gap * .7; y = .75; look = .75; } if (hero.state === 'attack' && hero.move?.special) { D *= .9; y = .7; } if (hero.up && hero.moveName === 'flykick' && hero.state === 'attack') y = .6; } const high = Math.max(hero.y, foe.y); y += high * .16; look += high * .46; D += high * .7; if (!title && !end) { D *= 1 - .15 * (G.w || 0); y -= .12 * (G.w || 0); }
  const asp = camera.aspect; if (asp < 1.45) D *= 1 + (1.45 - asp) * .85; if ((title || end) && asp > 1.2) mid.add(V(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(-1.15));
  if (camCut) { camA = a; camD = D; camM.copy(mid); camY.v = y; camY.l = look; camCut = false; film.cut = true; } else { camA += Math.atan2(Math.sin(a - camA), Math.cos(a - camA)) * (1 - Math.exp(-dt * 1.9)); const quick = hero.up || foe.up ? 7 : 3; camD = damp(camD, D, quick, dt); camM.lerp(mid, 1 - Math.exp(-dt * 5)); camY.v = damp(camY.v, y, quick, dt); camY.l = damp(camY.l, look, quick, dt); }
  const p = V(camM.x + Math.sin(camA) * camD, camY.v, camM.z + Math.cos(camA) * camD), r = Math.hypot(p.x, p.z); if (r > 8.7) { p.x *= 8.7 / r; p.z *= 8.7 / r; } for (const [ox, oz, R] of temple.obstacles) { const dx = p.x - ox, dz = p.z - oz, l = Math.hypot(dx, dz); if (l < R + .35) { p.x = ox + dx / l * (R + .35); p.z = oz + dz / l * (R + .35); } }
  const s = calm ? 0 : G.shake * .07; p.x += Math.sin(T * 1.1) * .012 + Math.sin(T * 91) * s; p.y += Math.sin(T * .8) * .010 + Math.sin(T * 113 + 1) * s; camera.position.copy(p); camera.lookAt(camM.x, camY.l, camM.z); if (!title) fov = clamp(2 * Math.atan((gap * .5 + .5) / (Math.hypot(p.x - camM.x, p.z - camM.z) * asp)) * 180 / Math.PI, fov, 78); // on a narrow screen, open the lens until both fighters fit
  if (!title && !end) { const h = Math.hypot(p.x - camM.x, p.z - camM.z), top = Math.max(hero.y + 2.1 * (hero.scale || 1), foe.y + 2.1 * (foe.scale || 1)); fov = clamp(2 * (Math.atan((top - p.y) / h) - Math.atan((camY.l - p.y) / h)) * 180 / Math.PI * 1.12, fov, 80); } // keep heads in the picture when they fly
  camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); film.focus.value = p.distanceTo(V(camM.x, camY.l, camM.z)); if (title && asp > 1.2) film.focus.value = p.distanceTo(hero.pos);
}

// ---------- drawing ----------
const WARM = [1, .43, .13], MOONC = [.42, .60, 1], warm = WARM.slice(), moonc = MOONC.slice();
function lights() {
  const pal = LEVELS[G.mode === 'title' || G.mode === 'select' ? 0 : level()]; for (let i = 0; i < 3; i++) { warm[i] = lerp(warm[i], pal.lamp[i], .03); moonc[i] = lerp(moonc[i], pal.moon[i], .03); } U.tint.value.set(warm[0] / WARM[0], warm[1] / WARM[1], warm[2] / WARM[2]); U.moonCol.value.setRGB(...moonc);
  const T = U.time.value, fl = i => .94 + .06 * Math.sin(T * (7 + i) + i * 9) * Math.sin(T * 3.1 + i), f = U.flash.value; moon.color.setRGB(moonc[0] + f * .5, moonc[1] + f * .4, moonc[2]); moon.intensity = 2.5 + f * 9; hall.color.setRGB(1, .52, .20); hall.intensity = 210;
  for (let i = 0; i < 7; i++) { const w = temple.big[i].w * fl(i), I = i < 5 ? 62 : 46; lamps[i].position.copy(U.lampP.value[temple.big[i].i]); lamps[i].color.setRGB(...warm); lamps[i].intensity = w * I; U.lampC.value[temple.big[i].i].set(...warm).multiplyScalar(w * I * .55); } U.lampC.value[7].set(1, .5, .19).multiplyScalar(34); temple.paper.color.setScalar(1.5); scene.environmentIntensity = 1.6 + f * 3;
  // heavy blows glow red on the way in
  const h = foe.state === 'attack' && foe.move.heavy && foe.t < foe.move.hit[1] ? smooth(0, .12, foe.t) : 0; for (const [q, k] of [[foe, h], [hero, hero.state === 'attack' && hero.move?.special ? .28 : 0]]) { const m = q.body.skinned[0].material; if (q === foe && !k && G.stage > 24) { m.emissive.setRGB(...warm); m.emissiveIntensity = (foe.o.glow - .45) * .10 * (1 + .4 * Math.sin(T * 2.2)); continue; } m.emissive.setRGB(1, q === hero ? .45 : .06, q === hero ? .10 : .02); m.emissiveIntensity = k * (.45 + .2 * Math.sin(T * 40)); }
}
function reflect() {
  rcam.position.copy(camera.position); rcam.position.y *= -1; const d = camera.getWorldDirection(V()); d.y *= -1; rcam.up.set(0, 1, 0); rcam.lookAt(d.add(rcam.position)); rcam.projectionMatrix.copy(camera.projectionMatrix); rcam.updateMatrixWorld(); rcam.matrixWorldInverse.copy(rcam.matrixWorld).invert(); reflM.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(rcam.projectionMatrix).multiply(rcam.matrixWorldInverse);
  temple.floor.visible = false; rain.show(false); renderer.setRenderTarget(refl); renderer.render(scene, rcam); renderer.setRenderTarget(null); temple.floor.visible = true; rain.show(true);
}
function draw(dt) { renderer.info.reset(); lights(); floor.update(G.dt ?? dt); BLOOD.value = floor.tex.value; renderer.shadowMap.needsUpdate = true; reflect(); renderer.setRenderTarget(film.main); renderer.render(scene, camera); film.exposure.value = 1.12; film.hurt.value = damp(film.hurt.value, G.mode === 'fight' ? smooth(.42, .05, hero.hp / hero.maxHp) * .8 + (hero.clock - (hero.lastHurt ?? -9) < .25 ? .45 : 0) : 0, 8, dt); film.drain.value = damp(film.drain.value, G.phase === 'lost' || G.phase === 'won' && G.pt < 1.6 ? .8 : (G.w || 0) * .6, G.w > .3 ? 14 : 5, dt); film.rush.value = G.mode === 'fight' ? (G.w || 0) * (calm ? .3 : 1) : 0; film.render(camera, Math.max(.004, dt), Q); }
function setQuality() { Q = QUAL[qn]; scale = 1; for (const [l, s] of [[moon, Q.sh], [hall, Q.lamp]]) { l.shadow.map?.dispose(); l.shadow.map = null; l.shadow.mapSize.set(s, s); } rain.quality(Q.rain); film.steps.value = Q.steps; resize(); }
function resize() { const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, Q.max); renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); const W = Math.max(2, w * dpr * Q.px * scale), H = Math.max(2, h * dpr * Q.px * scale); film.size(W, H, Q.msaa); refl.setSize(Math.max(2, W * Q.refl | 0), Math.max(2, H * Q.refl | 0)); film.cut = true; }
addEventListener('resize', () => ready && resize());

// ---------- buttons and HUD ----------
const panel = o => { const s = o ?? !$('opts').classList.contains('open'); $('opts').classList.toggle('open', s); $('optbtn').setAttribute('aria-expanded', s); }; $('optbtn').onclick = () => { panel(); if (G.mode === 'fight') pause(true); };
$('play').onclick = toSelect; $('restart').onclick = $('go').onclick = startRun; $('cont').onclick = resume; $('back').onclick = toTitle; document.querySelectorAll('[data-h]').forEach((b, i) => b.onclick = () => pickHero(i)); $('resume').onclick = () => { panel(false); pause(false); }; $('pausebtn').onclick = () => pause(true); $('quit').onclick = $('home').onclick = toTitle;
$('quality').value = qn; $('quality').onchange = e => { qn = e.target.value; store.set('quality', qn); setQuality(); }; $('blood').value = G.blood ? '1' : '0'; $('blood').onchange = e => { G.blood = e.target.value === '1'; store.set('blood', e.target.value); if (!G.blood) { floor.clear(); drops.clear(); G.wounds = []; for (const f of [hero, ...foes]) f.body.wash(1e4); } };
const setSound = on => { sound.mute(!on); store.set('sound', on ? 1 : 0); $('sound').value = on ? '1' : '0'; }; $('sound').value = sound.muted ? '0' : '1'; $('sound').onchange = e => setSound(e.target.value === '1');
const last = {}, css = (id, v) => { if (Math.abs((last[id] ?? -1) - v) > .002) { last[id] = v; $(id).style.transform = `scaleX(${v})`; } };
function hud() { [hero, foe].forEach((f, i) => { css('hp' + i, f.hp / f.maxHp); css(`hp${i}b`, f.hp / f.maxHp); css('bal' + i, Math.min(1, f.bal / 100)); $('bal' + i).parentElement.classList.toggle('hot', f.bal > 70); }); css('foc', hero.focus / 100); css('sta', hero.sta / 100); if (last.winded !== hero.winded) { last.winded = hero.winded; $('stam').classList.toggle('low', !!hero.winded); } const full = hero.focus >= 100; if (last.full !== full) { last.full = full; $('focus').classList.toggle('full', full); $('padsp').classList.toggle('full', full); $('foclabel').textContent = full ? document.body.classList.contains('touch') ? 'Art ready' : `Press I: ${MOVES[hero.o.special].name.toLowerCase()}` : 'Focus'; } if (last.combo !== G.combo) { last.combo = G.combo; if (G.combo > 1) $('combo').textContent = `${G.combo} hits`; $('combo').classList.toggle('on', G.combo > 1); } }
let prev = 0, ema = 16, slowT = 0, was = null, fixed = false; // drops sharpness when frames run slow, and puts it back if that did not help
function frame(now) { requestAnimationFrame(frame); if (!ready || G.hold) return; const raw = now - prev; prev = now; const dt = clamp(raw / 1000, .001, .04); if (raw < 200) { ema = lerp(ema, raw, .04); slowT += raw; if (slowT > 2500) { slowT = 0; let n = scale; if (!fixed) { if (ema > 23) { if (was && ema > was.ms * .95 && ++was.dud >= 2) { n = was.scale; fixed = true; } else { was ||= { ms: ema, scale, dud: 0 }; n = Math.max(.6, scale * .87); } } else { was = null; if (ema < 13.5) n = Math.min(1, scale * 1.08); } } if (Math.abs(n - scale) > .01) { scale = n; resize(); } } } if (G.mode !== 'pause') { update(dt); draw(dt); hud(); } }
// for testing: hold the loop, step it by hand, let the autopilot play
window.__game = { G, U, film, renderer, scene, camera, MOVES, get floor() { return floor; }, get drops() { return drops; }, get temple() { return temple; }, begin, startRun, toTitle, toSelect, pickHero, setHero, act, resume, retry, press, keys, moon, hall, lamps, get hero() { return hero; }, get foe() { return foe; }, get brain() { return brain; }, get ms() { return ema; }, get scale() { return scale; }, set auto(v) { G.auto = v; auto = null; }, set pilot(p) { G.auto = 1; auto = p; }, step(n, dt = 1 / 60) { for (let i = 0; i < n; i++) update(dt); }, draw(dt = 1 / 60) { draw(dt); hud(); }, set cut(v) { camCut = v; } };
boot().then(() => requestAnimationFrame(frame)).catch(e => { console.error(e); $('loadmsg').textContent = 'The game could not start: ' + e.message; });
