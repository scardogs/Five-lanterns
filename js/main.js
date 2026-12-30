// The game: rounds, input, camera, impacts and the frame loop.
import * as THREE from 'three';
import { bakeTextures } from './textures.js';
import { Temple } from './temple.js';
import { BLOOD } from './materials.js';
import { BloodFloor, Drops, Rain } from './effects.js';
import { Film } from './film.js';
import { Fighter, ARENA } from './fighter.js';
import { buildBody } from './body.js';
import { Outfit } from './cloth.js';
import { ROSTER } from './roster.js';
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
let temple, floor, drops, rain, pm, envRT, ready = false, hero, foe, foes = [], brain, pilot, titlePilot;
const G = { mode: 'load', phase: '', pt: 0, stage: 0, time: 0, ts: 1, stop: 0, slow: 0, lit: [0, 0, 0, 0, 0], combo: 0, comboT: 0, bestCombo: 0, shake: 0, blood: store.get('blood') !== '0', best: +store.get('best') || 0, next: 6, bolt: 9, wounds: [], tips: 0 };
sound.muted = store.get('sound') === '0';

async function boot() {
  const step = async (k, msg) => { $('bar').style.width = k * 100 + '%'; $('loadmsg').textContent = msg; await new Promise(r => setTimeout(r)); };
  await step(.05, 'Laying wet stone'); const tex = bakeTextures(renderer); floor = new BloodFloor(renderer);
  await step(.2, 'Raising the temple'); temple = new Temple(scene, tex, refl.texture, reflM); rain = new Rain(scene, temple.leafTex); drops = new Drops(scene, floor);
  for (let i = 0; i < ROSTER.length; i++) { await step(.45 + i * .07, i ? `Waking ${ROSTER[i].name}` : 'Drawing the stick men'); const o = ROSTER[i], f = new Fighter(o); f.body = buildBody(o, f.rig); f.outfit = new Outfit(o, f.rig, f.body.group); scene.add(f.body.group); f.vel3 = film.addActor(f.rig, f.body.skinned); i ? foes.push(f) : hero = f; }
  pm = new THREE.PMREMGenerator(renderer); envRT = pm.fromScene(temple.env, 0, .1, 100); scene.environment = envRT.texture;
  await step(.9, 'Calling the rain'); setQuality(); toTitle(); update(1 / 60); draw(1 / 60); await step(1, 'Ready'); ready = true;
}

// ---------- flow ----------
function setMode(m) { G.mode = m; document.body.dataset.mode = m; if (m === 'title') $('best').textContent = G.best ? `Fastest clear: ${fmt(G.best)}` : 'No one has lit all five yet'; }
const fmt = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
let sayT; function say(s, sub = '', ms = 1900) { $('say').textContent = s; $('sub').textContent = sub; $('say').classList.add('on'); $('sub').classList.toggle('on', !!sub); clearTimeout(sayT); sayT = setTimeout(() => { $('say').classList.remove('on'); $('sub').classList.remove('on'); }, ms); }
let tipT; const tip = (s, ms = 4200) => { $('tip').textContent = s; $('tip').classList.add('on'); clearTimeout(tipT); tipT = setTimeout(() => $('tip').classList.remove('on'), ms); };
function pickFoe(i) { foes.forEach((f, k) => { f.body.group.visible = k === i; f.vel3.on = k === i; }); foe = foes[i]; brain = new Brain(foe); foe.reset(0, -1.7, 0); foe.outfit.reset(); foe.body.clean(); $('foe').textContent = `${ROSTER[i + 1].name}, ${ROSTER[i + 1].title}`; G.wounds = []; }
function toTitle() { G.stage = 0; G.lit = [1, 1, 1, 1, 1]; floor.clear(); drops.clear(); pickFoe(4); hero.reset(0, 1.6, Math.PI); hero.outfit.reset(); hero.body.clean(); titlePilot = new Autopilot(hero, .9); G.phase = 'demo'; G.pt = 0; G.slow = 0; G.stop = 0; G.ts = 1; camCut = true; setMode('title'); }
function begin(i, fresh) { // meet master i
  if (fresh) { floor.clear(); G.time = 0; G.bestCombo = 0; hero.hp = hero.maxHp; hero.focus = 0; hero.body.clean(); } G.tired = 0; G.stage = i; G.lit = G.lit.map((_, k) => k < i ? 1 : 0); const hp = hero.hp, fo = hero.focus; hero.reset(-1.5, 0, Math.PI / 2); hero.hp = hp; hero.focus = fo; hero.outfit.reset(); pickFoe(i); foe.reset(1.5, 0, -Math.PI / 2); foe.outfit.reset(); drops.clear();
  for (const f of [hero, foe]) f.begin('show', REACT.salute, .2); G.phase = 'bow'; G.pt = 0; G.combo = 0; G.slow = 0; G.stop = 0; camCut = true; buffer = null; setMode('fight'); say(ROSTER[i + 1].name, ROSTER[i + 1].say, 2300); lampIcons(); $('view').focus?.();
}
function startRun() { sound.start(); begin(0, true); }
function retry() { // each loss to the same master takes a little out of them, so nobody stays stuck
  const tired = (G.tired || 0) + 1; sound.start(); hero.hp = hero.maxHp; begin(G.stage, false); G.tired = tired; foe.hp = foe.maxHp * Math.max(.55, 1 - tired * .09); hero.body.clean(); }
function lampIcons() { $('lamps').innerHTML = G.lit.map((l, i) => `<i class="${l ? 'on' : i === G.stage ? 'now' : ''}"></i>`).join(''); }
function endGame(won) {
  $('say').classList.remove('on'); $('sub').classList.remove('on'); $('tip').classList.remove('on');
  setMode('end'); const rec = won && !G.auto && (!G.best || G.time < G.best); if (rec) { G.best = G.time; store.set('best', G.time); } const n = ['first', 'second', 'third', 'fourth', 'last'][G.stage];
  $('endtitle').textContent = won ? 'All five burn' : 'The rain takes you'; $('endtext').textContent = won ? `The masters bow. The temple is yours tonight.${rec ? ' That is your fastest clear.' : ''}` : `${foe.o.name} kept the ${n} lantern dark. The lanterns you lit stay lit, so you can face ${foe.o.name} again.`; $('r1').textContent = fmt(G.time); $('r2').textContent = `${G.lit.filter(x => x).length} of 5`; $('r3').textContent = G.bestCombo; $('again').textContent = won ? 'Fight again from the gate' : `Face ${foe.o.name} again`; $('again').onclick = won ? startRun : retry; $('again').focus();
}
const pause = p => { if (p && G.mode === 'fight') { setMode('pause'); $('resume').focus(); } else if (!p && G.mode === 'pause') setMode('fight'); };

// ---------- input ----------
const keys = {}, touch = { x: 0, y: 0, block: false }; let buffer = null;
const press = a => { if (G.mode !== 'fight') return; if (G.phase === 'bow' && G.pt > .4) G.pt = 9; buffer = { a, t: .32 }; };
const KEY = { KeyJ: 'punch', KeyK: 'kick', KeyI: 'special', KeyU: 'special', Space: 'dodge' };
addEventListener('keydown', e => { if (e.target.matches?.('select')) return; if (G.mode === 'fight' && (e.code.startsWith('Arrow') || e.code === 'Space')) e.preventDefault(); keys[e.code] = true; if (e.repeat) return; if (KEY[e.code] && !(e.code === 'Space' && G.mode !== 'fight')) press(KEY[e.code]); if (e.code === 'Escape' || e.code === 'KeyP') { if ($('opts').classList.contains('open')) panel(false); else pause(G.mode === 'fight'); } if (e.code === 'KeyM') setSound(sound.muted); if (e.code === 'Enter' && G.mode === 'title' && ready && e.target === document.body) startRun(); });
addEventListener('keyup', e => keys[e.code] = false); addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (!G.auto) pause(true); });
$('view').addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && G.mode === 'fight') press(e.button === 2 ? 'kick' : 'punch'); }); addEventListener('contextmenu', e => e.preventDefault());
if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch'); addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });
document.querySelectorAll('[data-a]').forEach(b => { const a = b.dataset.a; b.addEventListener('pointerdown', e => { e.preventDefault(); if (a === 'block') touch.block = true; else press(a); }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => { if (a === 'block') touch.block = false; }); });
{ const s = $('stick'), k = s.firstElementChild, mv = e => { const r = s.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } touch.x = x; touch.y = y; k.style.transform = `translate(${x * 40}px,${y * 40}px)`; }, off = () => { touch.x = touch.y = 0; k.style.transform = ''; }; s.addEventListener('pointerdown', e => { s.setPointerCapture(e.pointerId); mv(e); }); s.addEventListener('pointermove', e => { if (s.hasPointerCapture(e.pointerId)) mv(e); }); s.addEventListener('pointerup', off); s.addEventListener('pointercancel', off); }
const padWas = {};
function readInput() {
  let x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + touch.x, y = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - touch.y, block = !!(keys.KeyL || keys.ShiftLeft || keys.ShiftRight || touch.block); const p = navigator.getGamepads?.()[0]; if (p) { if (Math.hypot(p.axes[0], p.axes[1]) > .25) { x = p.axes[0]; y = -p.axes[1]; } block ||= p.buttons[4]?.pressed || p.buttons[5]?.pressed; [[2, 'punch'], [3, 'kick'], [0, 'dodge'], [1, 'special']].forEach(([i, a]) => { const d = p.buttons[i]?.pressed; if (d && !padWas[i]) press(a); padWas[i] = d; }); }
  const r = V(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize(), f = V(r.z, 0, -r.x), w = r.multiplyScalar(x).addScaledVector(f, y), h = hero.forward; return { x: w.x * h.z - w.z * h.x, z: w.dot(h), block };
}
const PUNCH = ['jab', 'cross', 'hook', 'palm'], KICK = ['front', 'round', 'heel'];
function act(a, inp) { // turn a button into a move, following on from the last one
  if (a === 'dodge') { if (hero.busy && !(hero.state === 'attack' && hero.t > hero.move.hit[1])) return false; hero.dodge(inp.x, Math.abs(inp.x) + Math.abs(inp.z) < .2 ? -1 : inp.z); return true; }
  if (!hero.canChain()) return false; const c = hero.state === 'attack' ? hero.combo : []; if (hero.state !== 'attack') hero.combo = [];
  if (a === 'special') { if (hero.focus < 100) { tip('Focus is not full yet. Land hits and block at the last moment.', 1800); return true; } hero.focus = 0; hero.combo = []; hero.attack('dragon'); G.slow = Math.max(G.slow, .25); return true; }
  if (c.length >= 4) return false; const np = c.filter(n => PUNCH.includes(n)).length, nk = c.filter(n => KICK.includes(n)).length; hero.attack(a === 'punch' ? PUNCH[Math.min(3, nk ? 3 : np)] : KICK[Math.min(2, nk + (np >= 3 ? 2 : np ? 1 : 0))]); return true;
}

// ---------- impacts ----------
const tmp = V();
function contact(a, d) { if (a.state !== 'attack' || a.landed) return; const m = a.move; if (a.t < m.hit[0] || a.t > m.hit[1] + .01) return; const to = V().subVectors(d.pos, a.pos).setY(0), dist = to.length(); if (dist > m.reach + .12 || a.forward.dot(to.normalize()) < .45) return; if (d.inv > 0) { if (!a.slipped) { a.slipped = true; if (d === hero && G.mode === 'fight') { G.slow = .35; hero.focus = Math.min(100, hero.focus + 10); } } return; } if (d.helpless) return;
  a.landed = true; const p = a.rig.tip[m.limb].clone(), dir = to.clone(), r = d.receive(a, m), pw = clamp(m.dmg / 16, .4, 1.9); if (r === 'miss') return;
  if (m.side) { const f = a.forward; dir.addScaledVector(V(f.z, 0, -f.x), m.side * -.9).normalize(); }
  if (r === 'parry') { G.stop = .09; G.slow = Math.max(G.slow, .22); G.shake = Math.max(G.shake, .25); sound.play('parry'); drops.burst(p, dir.multiplyScalar(-1), 26, 0, { speed: 3.4, size: .007 }); if (d === hero) tip('Perfect block. Hit back now.', 1300); return; }
  if (r === 'block') { G.stop = .04; G.shake = Math.max(G.shake, .18 * pw); sound.play('block'); drops.burst(p, dir.multiplyScalar(-.6), 18, 0, { speed: 2.6, size: .007 }); drops.burst(p, dir, 2, 3, { speed: .7, size: .06, life: .5 }); return; }
  const ko = d.hp <= 0; G.stop = ko ? .16 : .045 + .045 * pw; G.shake = Math.max(G.shake, .30 * pw + (ko ? .5 : 0)); film.punch.value = Math.max(film.punch.value, pw * .5); sound.play(m.special ? 'boom' : 'hit', .6 + pw * .4); if (ko) { G.slow = 1.5; sound.play('boom'); }
  drops.burst(p, dir, 16 * pw | 0, 0, { speed: 3.2, size: .008, spread: 1 }); drops.burst(p, dir, 2, 3, { speed: 1, size: .07, life: .5 });
  if (G.blood) { const big = ko ? 2.4 : pw; drops.burst(p, dir, 190 * big | 0, 1, { speed: 3.2 + pw * 1.7, size: .0058, spread: .62, up: 1.7 }); drops.burst(p, V(dir.x * .5, .75, dir.z * .5), 46 * big | 0, 1, { speed: 2.9, size: .0092, spread: .5 }); drops.burst(p, dir, 16 * big | 0, 2, { speed: 2.2, size: .080, spread: .55, up: .4, life: .7 }); sound.play('blood', Math.min(1.4, big));
    const bone = m.aim === 'head' ? B.head : m.aim === 'leg' ? B.kn + 5 : m.aim === 'belly' ? B.spine : B.chest, q = d.rig.q[bone].clone().invert(), l = p.clone().sub(d.rig.p[bone]).applyQuaternion(q).divideScalar(d.scale).add(d.rig.r[bone]), c = d.rig.r[bone].clone(); if (bone === B.head) c.y = 1.668; const n = l.clone().sub(c); n.setLength(bone === B.head ? .122 : .046); if (bone !== B.head) n.y = l.y - c.y > .15 ? .15 : l.y - c.y; const rp = c.add(n); d.body.stain(rp, .055 + .045 * pw); d.body.stain(rp.clone().add(V((Math.random() - .5) * .1, -.09 - Math.random() * .12, .01)), .022 + .022 * pw); if (Math.random() < .5 * pw) a.body.stain(a.rig.r[m.limb < 2 ? B.ha + m.limb * 5 : B.ft + (m.limb - 2) * 5].clone().add(V(0, -.04, .03)), .06);
    G.wounds.push({ f: d, bone, p: rp, t: ko ? 3.2 : .35 + pw * .5, rate: ko ? 200 : 90 * pw }); }
  if (a === hero) { hero.focus = Math.min(100, hero.focus + (m.special ? 0 : m.dmg * .95)); G.combo++; G.comboT = 1.7; G.bestCombo = Math.max(G.bestCombo, G.combo); } else hero.focus = Math.min(100, hero.focus + m.dmg * .5);
}
function bleed(dt) { for (const w of G.wounds) { w.t -= dt; let n = w.rate * dt; n = (n | 0) + (Math.random() < n % 1 ? 1 : 0); w.f.rig.point(w.bone, w.p, tmp); for (let i = 0; i < n; i++) drops.add(tmp.x, tmp.y, tmp.z, (Math.random() - .5) * .9, Math.random() * 1.1, (Math.random() - .5) * .9, .005 + Math.random() * .006, 1, 2); if (w.f.state === 'ko' && w.f.t > .7 && Math.random() < dt * 12) floor.splat(tmp.x + (Math.random() - .5) * .22, tmp.z + (Math.random() - .5) * .22, .12 + Math.random() * .2, .6); } G.wounds = G.wounds.filter(w => w.t > 0); }
function heard(f) { for (const e of f.events) { if (e.k === 'step') { const p = f.feet[e.foot].plant, v = clamp(e.sp * .22, .25, 1); sound.play('step', v); drops.burst(V(p.x, .015, p.z), V(0, .7, 0), 5 + 9 * v | 0, 0, { speed: 1.0 + v, size: .0055, spread: 1, up: .5 }); } else if (e.k === 'effort') sound.play('whoosh', e.heavy ? 1.3 : .8); else if (e.k === 'dodge' || e.k === 'charge') sound.play(e.k); else if (e.k === 'broken') { sound.play('boom', .6); if (G.mode === 'fight') tip(f === hero ? 'Your balance broke.' : 'Balance broken. Hit hard now.', 1400); } } f.events.length = 0; if (f.helpless && !f.thud && f.t > .38) { f.thud = true; sound.play('fall'); G.shake = Math.max(G.shake, .3); drops.burst(V(f.pos.x, .02, f.pos.z), V(0, .8, 0), 46, 0, { speed: 2.4, size: .008, spread: 1.1 }); } if (!f.helpless) f.thud = false; if (f.state !== 'attack') f.slipped = false; }

// ---------- one step of the game ----------
let auto = null, glint = 0;
function update(raw) {
  G.slow = Math.max(0, G.slow - raw); G.stop = Math.max(0, G.stop - raw); const dt = raw * (G.stop > 0 ? .04 : G.slow > 0 ? .30 : 1); G.dt = dt; const T = U.time.value += dt; U.wind.value = .5 + .5 * Math.sin(T * .31) + .35 * Math.sin(T * .83);
  if (G.mode === 'fight' || G.mode === 'title') { G.pt += raw; let a = { x: 0, z: 0, block: false }, b = a;
    if (G.mode === 'title') { a = titlePilot.update(dt, foe); b = brain.update(dt, hero); hero.hp = Math.max(hero.hp, 40); foe.hp = Math.max(foe.hp, 45); }
    else if (G.phase === 'bow') { if (G.pt > 2.7 || G.pt > 8) { G.phase = 'fight'; hero.idle(.25); foe.idle(.25); say('Fight', '', 750); sound.play('gong'); if (!G.stage && !G.auto) lesson(); } }
    else if (G.phase === 'fight') { G.time += raw; if (G.auto) a = (auto ||= new Autopilot(hero, G.auto)).update(dt, foe); else { a = readInput(); if (buffer) { buffer.t -= raw; if (act(buffer.a, a) || buffer.t < 0) buffer = null; } } b = brain.update(dt, hero);
      if (foe.hp <= 0) { G.phase = 'won'; G.pt = 0; } else if (hero.hp <= 0) { G.phase = 'lost'; G.pt = 0; sound.play('low'); } }
    else if (G.phase === 'won') { if (G.pt > 2.3 && !G.lit[G.stage]) { G.lit[G.stage] = 1; sound.play('light'); lampIcons(); say(['The first lantern burns', 'Two lanterns burn', 'Three lanterns burn', 'Four lanterns burn', 'All five burn'][G.stage], G.stage < 4 ? 'You catch your breath.' : '', 2600); hero.begin('show', REACT.victory, .3); hero.hp = Math.min(hero.maxHp, hero.hp + 60); } if (G.pt > 5.6) { if (G.stage < 4) begin(G.stage + 1, false); else endGame(true); } }
    else if (G.phase === 'lost' && G.pt > 2.6) endGame(false);
    hero.update(dt, foe, a); foe.update(dt, hero, b); { const d = V().subVectors(foe.pos, hero.pos).setY(0), l = d.length() || .01, min = hero.helpless || foe.helpless ? .35 : .66; if (l < min) { d.multiplyScalar((min - l) / l * .5); hero.pos.sub(d); foe.pos.add(d); } }
    contact(hero, foe); contact(foe, hero); heard(hero); heard(foe); G.comboT -= dt; if (G.comboT < 0) G.combo = 0;
    if (foe.state === 'attack' && foe.move.heavy && foe.t < foe.move.hit[0] && G.mode === 'fight') { if (glint !== foe.id) { glint = foe.id; if (G.tips < 4) { G.tips++; tip('Red glow: you cannot block this. Dodge it.', 1600); } } }
  } else if (G.mode === 'end') { hero.update(dt, foe, { x: 0, z: 0 }); foe.update(dt, hero, { x: 0, z: 0 }); heard(hero); heard(foe); }
  for (const f of [hero, foe]) { if (f.outfit.stale && dt > .005) { f.outfit.stale = false; f.outfit.settle(); } f.outfit.update(dt, .8 + U.wind.value * 1.6); f.body.wash(dt); } if (G.blood) bleed(dt); drops.update(dt);
  // lightning
  G.bolt -= raw; if (G.bolt < 0) { G.bolt = 11 + Math.random() * 15; G.fl = 1; const d = 500 + Math.random() * 1300; setTimeout(() => sound.play('thunder', 1 - d / 2600), d); } G.fl = Math.max(0, (G.fl || 0) - raw * 1.7); const fl = G.fl > 0 ? G.fl ** 2 * (.55 + .45 * Math.sin(T * 71) * Math.sin(T * 43)) : 0; U.flash.value = calm ? fl * .12 : fl;
  sound.music(G.mode === 'fight' && G.phase === 'fight' ? .55 + .45 * (1 - Math.min(hero.hp / hero.maxHp, foe.hp / foe.maxHp)) : 0); if (G.mode === 'fight' && hero.hp < 28 && hero.hp > 0) { G.beat = (G.beat || 0) - raw; if (G.beat < 0) { G.beat = 1; sound.play('heart'); } }
  temple.big.forEach(l => { const want = l.i < 5 ? G.lit[l.i] : .55; l.w = damp(l.w, want, want > l.w ? 1.6 : 4, raw); }); temple.update(dt, T, U.wind.value);
  G.shake *= Math.exp(-6 * raw); film.punch.value *= Math.exp(-9 * raw); moveCamera(raw);
}
const lesson = () => { ['J punches, K kicks. Press them again to chain moves.', 'Hold L to block. Block just before a hit lands to knock them open.', 'Space dodges. When a master glows red, dodge.', 'When Focus fills, press I for the dragon palm.'].forEach((s, i) => setTimeout(() => G.mode === 'fight' && G.stage === 0 && tip(document.body.classList.contains('touch') ? s.replace('J punches, K kicks. Press them again', 'Tap Punch and Kick. Tap again').replace('Hold L', 'Hold Block').replace('Space dodges', 'Dodge slips past hits').replace('press I', 'tap Palm') : s, 4600), 900 + i * 6000)); };

// ---------- camera ----------
let camCut = true, camA = 0, camD = 4, side = 1; const camM = V(), camY = { v: 1.2 };
function moveCamera(dt) {
  const mid = hero.pos.clone().add(foe.pos).multiplyScalar(.5), d = V().subVectors(foe.pos, hero.pos).setY(0), gap = d.length(), ax = Math.atan2(d.x, d.z), title = G.mode === 'title' || G.mode === 'load', end = G.mode === 'end', T = U.time.value; let a, D, y = 1.12, look = .98, fov = 34;
  if (title) { a = Math.PI * .5 - .95 + Math.sin(T * .10) * .42; a = Math.sin(T * .09) * .5 + .15; D = 5.2; y = .85; look = 1.12; } else if (end) { a = ax - side * 1.1 + Math.sin(T * .1) * .15; D = 4.6; y = .75; } else { const o = [1, -1].map(s => ax - Math.PI - s * -1.92); const near = s => Math.abs(Math.atan2(Math.sin(camA - s), Math.cos(camA - s))); if (camCut) side = 0; const pick = side === 0 ? 0 : near(o[0]) < near(o[1]) ? 0 : 1; side = pick ? -1 : 1; a = o[pick]; D = 3.35 + Math.max(0, gap - .8) * .95; if (G.phase === 'bow') { D = 4.1 - G.pt * .2; y = .8; } if (G.phase === 'won' && G.pt < 2.2) { D = 3.5 + gap * .75; y = .7; look = .85; a += G.pt * .12; } if (G.phase === 'won' && G.pt > 2.2) { D = 5.4 + gap * .5; y = 1.1; look = 1.35; } if (G.phase === 'lost') { D = 3.4 + gap * .7; y = .75; look = .75; } if (hero.state === 'attack' && hero.move?.special) { D *= .82; y = .8; } }
  const asp = camera.aspect; if (asp < 1.45) D *= 1 + (1.45 - asp) * .85; if ((title || end) && asp > 1.2) mid.add(V(Math.cos(a), 0, -Math.sin(a)).multiplyScalar(-1.15));
  if (camCut) { camA = a; camD = D; camM.copy(mid); camY.v = y; camY.l = look; camCut = false; film.cut = true; } else { camA += Math.atan2(Math.sin(a - camA), Math.cos(a - camA)) * (1 - Math.exp(-dt * 1.9)); camD = damp(camD, D, 3, dt); camM.lerp(mid, 1 - Math.exp(-dt * 5)); camY.v = damp(camY.v, y, 3, dt); camY.l = damp(camY.l, look, 3, dt); }
  const p = V(camM.x + Math.sin(camA) * camD, camY.v, camM.z + Math.cos(camA) * camD), r = Math.hypot(p.x, p.z); if (r > 8.7) { p.x *= 8.7 / r; p.z *= 8.7 / r; } for (const [ox, oz, R] of temple.obstacles) { const dx = p.x - ox, dz = p.z - oz, l = Math.hypot(dx, dz); if (l < R + .35) { p.x = ox + dx / l * (R + .35); p.z = oz + dz / l * (R + .35); } }
  const s = calm ? 0 : G.shake * .07; p.x += Math.sin(T * 1.1) * .012 + Math.sin(T * 91) * s; p.y += Math.sin(T * .8) * .010 + Math.sin(T * 113 + 1) * s; camera.position.copy(p); camera.lookAt(camM.x, camY.l, camM.z); if (!title) fov = clamp(2 * Math.atan((gap * .5 + .5) / (Math.hypot(p.x - camM.x, p.z - camM.z) * asp)) * 180 / Math.PI, fov, 78); // on a narrow screen, open the lens until both fighters fit
  camera.fov = fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); film.focus.value = p.distanceTo(V(camM.x, camY.l, camM.z)); if (title && asp > 1.2) film.focus.value = p.distanceTo(hero.pos);
}

// ---------- drawing ----------
const WARM = [1, .43, .13];
function lights() {
  const T = U.time.value, fl = i => .94 + .06 * Math.sin(T * (7 + i) + i * 9) * Math.sin(T * 3.1 + i), f = U.flash.value; moon.color.setRGB(.42 + f * .5, .60 + f * .4, 1); moon.intensity = 2.5 + f * 9; hall.color.setRGB(1, .52, .20); hall.intensity = 210;
  for (let i = 0; i < 7; i++) { const w = temple.big[i].w * fl(i), I = i < 5 ? 62 : 46; lamps[i].position.copy(U.lampP.value[temple.big[i].i]); lamps[i].color.setRGB(...WARM); lamps[i].intensity = w * I; U.lampC.value[temple.big[i].i].set(...WARM).multiplyScalar(w * I * .55); } U.lampC.value[7].set(1, .5, .19).multiplyScalar(34); temple.paper.color.setScalar(1.5); scene.environmentIntensity = 1.6 + f * 3;
  // heavy blows glow red on the way in
  const h = foe.state === 'attack' && foe.move.heavy && foe.t < foe.move.hit[1] ? smooth(0, .12, foe.t) : 0; for (const [q, k] of [[foe, h], [hero, hero.state === 'attack' && hero.move?.special ? .8 : 0]]) { const m = q.body.skinned[0].material; m.emissive.setRGB(1, q === hero ? .45 : .06, q === hero ? .10 : .02); m.emissiveIntensity = k * (.45 + .2 * Math.sin(T * 40)); }
}
function reflect() {
  rcam.position.copy(camera.position); rcam.position.y *= -1; const d = camera.getWorldDirection(V()); d.y *= -1; rcam.up.set(0, 1, 0); rcam.lookAt(d.add(rcam.position)); rcam.projectionMatrix.copy(camera.projectionMatrix); rcam.updateMatrixWorld(); rcam.matrixWorldInverse.copy(rcam.matrixWorld).invert(); reflM.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(rcam.projectionMatrix).multiply(rcam.matrixWorldInverse);
  temple.floor.visible = false; rain.show(false); renderer.setRenderTarget(refl); renderer.render(scene, rcam); renderer.setRenderTarget(null); temple.floor.visible = true; rain.show(true);
}
function draw(dt) { renderer.info.reset(); lights(); floor.update(G.dt ?? dt); BLOOD.value = floor.tex.value; renderer.shadowMap.needsUpdate = true; reflect(); renderer.setRenderTarget(film.main); renderer.render(scene, camera); film.exposure.value = 1.12; film.hurt.value = damp(film.hurt.value, G.mode === 'fight' ? smooth(45, 5, hero.hp) * .8 + (hero.clock - (hero.lastHurt ?? -9) < .25 ? .45 : 0) : 0, 8, dt); film.drain.value = damp(film.drain.value, G.phase === 'lost' || G.phase === 'won' && G.pt < 1.6 ? .8 : 0, 5, dt); film.render(camera, Math.max(.004, dt), Q); }
function setQuality() { Q = QUAL[qn]; scale = 1; for (const [l, s] of [[moon, Q.sh], [hall, Q.lamp]]) { l.shadow.map?.dispose(); l.shadow.map = null; l.shadow.mapSize.set(s, s); } rain.quality(Q.rain); film.steps.value = Q.steps; resize(); }
function resize() { const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, Q.max); renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); const W = Math.max(2, w * dpr * Q.px * scale), H = Math.max(2, h * dpr * Q.px * scale); film.size(W, H, Q.msaa); refl.setSize(Math.max(2, W * Q.refl | 0), Math.max(2, H * Q.refl | 0)); film.cut = true; }
addEventListener('resize', () => ready && resize());

// ---------- buttons and HUD ----------
const panel = o => { const s = o ?? !$('opts').classList.contains('open'); $('opts').classList.toggle('open', s); $('optbtn').setAttribute('aria-expanded', s); }; $('optbtn').onclick = () => { panel(); if (G.mode === 'fight') pause(true); };
$('play').onclick = $('restart').onclick = startRun; $('resume').onclick = () => { panel(false); pause(false); }; $('pausebtn').onclick = () => pause(true); $('quit').onclick = $('home').onclick = toTitle;
$('quality').value = qn; $('quality').onchange = e => { qn = e.target.value; store.set('quality', qn); setQuality(); }; $('blood').value = G.blood ? '1' : '0'; $('blood').onchange = e => { G.blood = e.target.value === '1'; store.set('blood', e.target.value); if (!G.blood) { floor.clear(); drops.clear(); G.wounds = []; for (const f of [hero, ...foes]) f.body.clean(); } };
const setSound = on => { sound.mute(!on); store.set('sound', on ? 1 : 0); $('sound').value = on ? '1' : '0'; }; $('sound').value = sound.muted ? '0' : '1'; $('sound').onchange = e => setSound(e.target.value === '1');
const last = {}, css = (id, v) => { if (Math.abs((last[id] ?? -1) - v) > .002) { last[id] = v; $(id).style.transform = `scaleX(${v})`; } };
function hud() { [hero, foe].forEach((f, i) => { css('hp' + i, f.hp / f.maxHp); css(`hp${i}b`, f.hp / f.maxHp); css('bal' + i, Math.min(1, f.bal / 100)); $('bal' + i).parentElement.classList.toggle('hot', f.bal > 70); }); css('foc', hero.focus / 100); const full = hero.focus >= 100; if (last.full !== full) { last.full = full; $('focus').classList.toggle('full', full); $('padsp').classList.toggle('full', full); $('foclabel').textContent = full ? document.body.classList.contains('touch') ? 'Palm ready' : 'Press I: dragon palm' : 'Focus'; } if (last.combo !== G.combo) { last.combo = G.combo; if (G.combo > 1) $('combo').textContent = `${G.combo} hits`; $('combo').classList.toggle('on', G.combo > 1); } }
let prev = 0, ema = 16, slowT = 0, was = null, fixed = false; // drops sharpness when frames run slow, and puts it back if that did not help
function frame(now) { requestAnimationFrame(frame); if (!ready || G.hold) return; const raw = now - prev; prev = now; const dt = clamp(raw / 1000, .001, .04); if (raw < 200) { ema = lerp(ema, raw, .04); slowT += raw; if (slowT > 2500) { slowT = 0; let n = scale; if (!fixed) { if (ema > 23) { if (was && ema > was.ms * .95 && ++was.dud >= 2) { n = was.scale; fixed = true; } else { was ||= { ms: ema, scale, dud: 0 }; n = Math.max(.6, scale * .87); } } else { was = null; if (ema < 13.5) n = Math.min(1, scale * 1.08); } } if (Math.abs(n - scale) > .01) { scale = n; resize(); } } } if (G.mode !== 'pause') { update(dt); draw(dt); hud(); } }
// for testing: hold the loop, step it by hand, let the autopilot play
window.__game = { G, U, film, renderer, scene, camera, MOVES, get floor() { return floor; }, get drops() { return drops; }, get temple() { return temple; }, begin, startRun, toTitle, retry, press, keys, moon, hall, lamps, get hero() { return hero; }, get foe() { return foe; }, get brain() { return brain; }, get ms() { return ema; }, get scale() { return scale; }, set auto(v) { G.auto = v; auto = null; }, step(n, dt = 1 / 60) { for (let i = 0; i < n; i++) update(dt); }, draw(dt = 1 / 60) { draw(dt); hud(); }, set cut(v) { camCut = v; } };
boot().then(() => requestAnimationFrame(frame)).catch(e => { console.error(e); $('loadmsg').textContent = 'The game could not start: ' + e.message; });
