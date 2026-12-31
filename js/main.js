// The game: rounds, input, camera, impacts and the frame loop.
import * as THREE from 'three';
import { bakeTextures } from './textures.js';
import { Temple, FINE } from './temple.js';
import { Tower } from './tower.js';
import { BLOOD, AROUND } from './materials.js';
import { BloodFloor, Drops, Rain, Trails, Rings, Blobs } from './effects.js';
import { QUAL, ORDER, dress, guess, Watch, Clock } from './quality.js';
import { STYLES, moveList } from './styles.js';
import { Film } from './film.js';
import { Replay } from './replay.js';
import { Fighter, ARENA } from './fighter.js';
import { buildBody } from './body.js';
import { Outfit, CLOTH } from './cloth.js';
import { HEROES, FOES, LEVELS, TOTAL, HARD, opponent, growth } from './roster.js';
import { REALMS } from './levels.js';
import { UPS, ELEMENT, KINDS, WAKE, Magic, fresh, revive, owed, offer, card, take, sample, stats, NONE } from './powers.js';
import { Elements } from './elements.js';
import { REACT, MOVES } from './moves.js';
import { Brain, Dummy, Autopilot, threat, rateOf } from './ai.js';
import { Sound } from './audio.js';
import { B } from './rig.js';
import { U, MOON, clamp, lerp, smooth, damp } from './shared.js';

const $ = id => document.getElementById(id), store = { get(k) { try { return localStorage.getItem('fivelanterns.' + k); } catch { return null; } }, set(k, v) { try { localStorage.setItem('fivelanterns.' + k, v); } catch { } } };
// quality: qn is what the player chose (auto, low, medium, high or potato), Q the setting in use, scale how much its sharpness has been turned down
let qn = QUAL[store.get('quality')] ? store.get('quality') : 'auto', Q = QUAL.low, scale = 1;
let renderer; try { renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: false, powerPreference: 'high-performance', stencil: false }); } catch { $('loadmsg').textContent = 'This game needs WebGL 2, which this browser or device has switched off.'; throw new Error('WebGL unavailable'); }
renderer.toneMapping = THREE.NoToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, .12, 120), rcam = new THREE.PerspectiveCamera();
const moon = new THREE.DirectionalLight(0xffffff, 1); moon.castShadow = true; moon.position.copy(MOON).multiplyScalar(30); Object.assign(moon.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 60 }); moon.shadow.bias = -.0006; moon.shadow.normalBias = .02; moon.shadow.radius = 2;
const hall = new THREE.SpotLight(0xffffff, 1, 0, .80, .75, 2); hall.castShadow = true; hall.position.set(-1.6, 4.3, -11.2); hall.target.position.set(.4, .3, 1); hall.shadow.camera.near = .5; hall.shadow.camera.far = 32; hall.shadow.bias = -.0004; hall.shadow.normalBias = .02; hall.shadow.radius = 3; scene.add(moon, hall, hall.target);
const lamps = Array.from({ length: 7 }, () => { const l = new THREE.PointLight(0xffffff, 0, 0, 2); scene.add(l); return l; });
const film = new Film(renderer, moon), sound = new Sound(), refl = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), reflM = new THREE.Matrix4();
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let magic, fx, temple, tower, floor, drops, rain, trails, rings, replay, pm, envRT, ready = false, hero, foe, foes = [], heroes = [], brain, pilot, titlePilot;
const G = { mode: 'load', phase: '', pt: 0, stage: 0, time: 0, ts: 1, stop: 0, slow: 0, lit: [0, 0, 0, 0, 0], combo: 0, comboT: 0, bestCombo: 0, shake: 0, blood: store.get('blood') !== '0', next: 6, bolt: 9, wounds: [], tips: 0, hi: clamp(+store.get('hero') || 0, 0, 4) };
// The game once had a second climb, with weapons, saved under 'run'. If that is the only one a player has, it carries on here.
const RUN = 'run.fists', BEST = 'best100.fists'; if (store.get(RUN) === null && store.get('run')) store.set(RUN, store.get('run'));
const level = () => G.stage / 5 | 0, saved = () => { try { const s = JSON.parse(store.get(RUN)); return s && s.stage > 0 && s.stage < TOTAL ? s : null; } catch { return null; } };
sound.muted = store.get('sound') === '0';

async function boot() {
  const step = async (k, msg) => { $('bar').style.width = k * 100 + '%'; $('loadmsg').textContent = msg; await new Promise(r => setTimeout(r)); };
  await step(.02, 'Trimming the lamps'); sizeUp(); FINE.k = Q.detail;
  await step(.05, 'Laying wet stone'); const tex = bakeTextures(renderer, Q.tex); await step(.12, 'Laying wet stone'); floor = new BloodFloor(renderer);
  await step(.16, 'Raising the temple'); temple = new Temple(scene, tex, refl.texture, reflM); rain = new Rain(scene, temple.leafTex); tower = new Tower(scene, temple, rain, film); drops = new Drops(scene, floor); trails = new Trails(scene); rings = new Rings(scene); fx = new Elements(scene, { drops, rings, floor }); magic = new Magic({ G, sound, get hero() { return hero; }, get foe() { return foe; }, get fx() { return fx; }, shake(k) { G.shake = Math.max(G.shake, k); film.punch.value = Math.max(film.punch.value, k * .8); } });
  replay = new Replay({ G, renderer, floor, drops, trails, rings, sound, film, camera, temple, calm, total: TOTAL, hero: () => hero, foe: () => foe, ended: () => { G.pt = 1.7; camCut = true; buffer = null; } });
  for (let i = 0; i < 10; i++) { const mine = i < 5, o = mine ? { ...HEROES[i] } : FOES[i - 5]; if (i % 3 === 0) await step(.4 + i * .01, 'Calling the fighters'); const f = new Fighter(o); f.skin0 = o.skin; f.body = buildBody(o, f.rig); f.outfit = new Outfit(o, f.rig, f.body.group, f.body); scene.add(f.body.group); f.vel3 = film.addActor(f.rig, f.body.skinned, f.body.dents); (mine ? heroes : foes).push(f); }
  pm = new THREE.PMREMGenerator(renderer); envRT = pm.fromScene(temple.env, 0, .1, 100); scene.environment = envRT.texture;
  setQuality(); setHero(G.hi); toTitle();
  for (const f of [hero, foe]) { await step(f === hero ? .52 : .7, f === hero ? `Calling ${f.o.name}` : 'Waking the masters'); while (!f.body.grow(Q.mesh, 40)) await step(f === hero ? .6 : .78, $('loadmsg').textContent); } // the two on the title first. The others are made while it shows.
  await step(.86, 'Calling the rain'); update(1 / 60); await prepare(); draw(1 / 60); await step(1, 'Ready'); ready = true;
}

// ---------- flow ----------
function setMode(m) { G.mode = m; if (!G.train) delete document.body.dataset.train; document.body.dataset.mode = m; if (m === 'title') { const a = +store.get(BEST), t = +store.get('top'); $('best').textContent = [t && `Highest level: ${t}`, a && `Fastest clear: ${fmt(a)}`].filter(Boolean).join('. ') || 'Five hundred fights. No one has won them all yet.'; } }
const fmt = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
let sayT; function say(s, sub = '', ms = 1900) { $('say').textContent = s; $('sub').textContent = sub; $('say').classList.add('on'); $('sub').classList.toggle('on', !!sub); clearTimeout(sayT); sayT = setTimeout(() => { $('say').classList.remove('on'); $('sub').classList.remove('on'); }, ms); }
let tipT; const tip = (s, ms = 4200) => { $('tip').textContent = s; $('tip').classList.add('on'); clearTimeout(tipT); tipT = setTimeout(() => $('tip').classList.remove('on'), ms); };
function setHero(i) { G.hi = i; heroes.forEach((f, k) => { f.body.group.visible = k === i; f.vel3.on = k === i; }); hero = heroes[i]; hero.tires = false; auto = null; grow(0); }
function grow(L) { const b = HEROES[G.hi], g = growth(L), m = hero.mods = stats(G.run), o = hero.o; hero.maxHp = b.hp * g.hp * m.life; o.power = b.power * g.power; o.walk = (b.walk || 1) * m.walk; o.speed = b.speed * m.speed; o.parry = (b.parry || .20) * m.parry; }
function pickFoe(n) { const o = opponent(n), i = o.body, c = LEVELS[n / 5 | 0].skin; foes.forEach((f, k) => { f.body.group.visible = k === i; f.vel3.on = k === i; }); foe = foes[i]; foe.o = o; foe.maxHp = o.hp; foe.scale = o.size; const k0 = foe.skin0, m = foe.body.skinned[0].material; c ? m.color.setRGB(...c.map((v, j) => v * (.75 + .5 * [.6, 1, .4, .2, .9][i]) / k0[j])) : m.color.setRGB(1, 1, 1); { const L = n / 5 | 0; foe.body.dye(L < 10 ? L : 1 + (L * 7 + (L / 10 | 0) * 2) % 9); } brain = new Brain(foe); foe.deathless = hero.deathless = false; foe.reset(0, -1.7, 0); foe.outfit.reset(); foe.body.clean(); $('foe').textContent = foe.o.name; G.wounds = []; }
function toTitle() { replay.drop(); G.run = null; magic.clear(); climbing(false); tower.go(-1); sound.inside(0); if (G.train) setHero(G.train.home); G.train = null; G.stage = 0; G.lit = [1, 1, 1, 1, 1]; floor.clear(); drops.clear(); trails.clear(); grow(6); pickFoe(24); hero.tires = false; hero.reset(0, 1.6, Math.PI); hero.outfit.reset(); hero.body.clean(); titlePilot = new Autopilot(hero, .9); G.phase = 'demo'; G.pt = 0; G.slow = 0; G.stop = 0; G.dodge = 0; G.w = 0; G.ts = 1; camCut = true; setMode('title'); }
function toSelect() { sound.start(); toTitle(); setMode('select'); pickHero(G.hi); }
function pickHero(i) {
  setHero((i + 5) % 5); store.set('hero', G.hi); const h = HEROES[G.hi], s = saved(); hero.reset(0, 0, Math.PI); hero.outfit.reset(); hero.body.clean(); G.phase = 'demo'; G.pt = 0; G.demo = 0; camCut = true; foe.body.group.visible = foe.vel3.on = false; foe.reset(0, -2.6, 0); trails.clear(); { const S = STYLES[h.id]; $('hstyle').innerHTML = `<b>${S.name}</b> ${S.line}`; }
  $('hname').textContent = h.name; $('htitle').textContent = h.title; $('habout').textContent = h.about; $('hart').textContent = h.art; ['Power', 'Speed', 'Health'].forEach((n, k) => { const e = $('bar' + k); e.setAttribute('aria-label', `${n} ${h.bars[k]} of 5`); e.innerHTML = Array.from({ length: 5 }, (_, j) => `<i class="${j < h.bars[k] ? 'on' : ''}"></i>`).join(''); });
  document.querySelectorAll('[data-h]').forEach((b, k) => b.setAttribute('aria-pressed', k === G.hi)); $('cont').hidden = !s; if (s) $('cont').textContent = `Continue: level ${(s.stage / 5 | 0) + 1}, fight ${s.stage % 5 + 1}`; $('go').textContent = s ? 'Start from level 1' : 'Begin the climb'; $('go').classList.toggle('go', !s); $('cont').classList.toggle('go', !!s);
}
function demo(dt) { // the chosen fighter shows what they can do
  if (hero.state === 'idle') { const c = V(-hero.pos.x, 0, -hero.pos.z); if (c.length() < .3) c.copy(hero.forward); foe.pos.copy(hero.pos).add(c.setLength(2.5)); if (G.pt > .9) { const S = hero.school, m = [S.P[3], S.K[2], S.fly, S.special][G.demo++ % 4]; hero.attack(m); G.pt = 0; } } else G.pt = 0;
  hero.update(dt, foe, { x: 0, z: 0 }); heard(hero);
}
function begin(i, anew, quiet) { // meet opponent i
  replay.drop(); magic.clear();
  if (anew) { floor.clear(); G.time = 0; hero.maxHp = 0; G.bestCombo = 0; hero.hp = hero.maxHp; hero.focus = 0; hero.body.clean(); } const L0 = level(), first = i % 5 === 0; G.stage = i; G.lit = G.lit.map((_, k) => k < i % 5 ? 1 : 0); grow(level()); if (anew || first && L0 !== level()) { hero.hp = hero.maxHp; hero.body.mend(1); floor.clear(); } G.first = first; const hp = hero.hp, fo = hero.focus; hero.tires = true; hero.reset(-1.5, 0, Math.PI / 2); hero.hp = hp; hero.focus = fo; hero.outfit.reset(); pickFoe(i); foe.reset(1.5, 0, -Math.PI / 2); foe.outfit.reset(); drops.clear(); trails.clear();
  const up = tower.n !== level() && !G.auto && !quiet; if (!up) { climbing(false); tower.go(level()); } sound.inside(tower.kind(level()));
  G.phase = 'bow'; G.pt = 0; G.combo = 0; G.slow = 0; G.stop = 0; G.dodge = 0; G.w = 0; camCut = true; buffer = null; setMode('fight'); G.named = !first; lampIcons(); $('view').focus?.(); if (up) { G.phase = 'climb'; climbing(true); } else arrive();
}
/** The two bow to each other */
function arrive() {
  for (const f of [hero, foe]) f.begin('show', REACT.salute, .2); G.phase = 'bow'; G.pt = 0; camCut = true; if (G.first) { say(`Level ${level() + 1}`, LEVELS[level()].name, 1500); sound.play('gong', .7); } else say(foe.o.name, foe.o.say, 1900);
}
/** The picture of the tower between levels, with a lantern going up to the next floor. The new floor is built behind it. */
function climbing(on) {
  const e = $('climb'); if (!on) { e.classList.remove('on'); return; } const n = level(); G.stepT = .5; $('say').classList.remove('on'); $('sub').classList.remove('on'); $('tip').classList.remove('on');
  const f = n % 10; $('storeys').innerHTML = Array.from({ length: 10 }, (_, i) => `<li class="${i < f ? 'done' : i === f ? 'now' : ''}"></li>`).reverse().join('') + '<i></i>'; $('climbn').textContent = `Level ${n + 1}`; $('climbt').textContent = LEVELS[n].name; $('climbr').textContent = n % 10 ? REALMS[n / 10 | 0].name : `You enter: ${REALMS[n / 10 | 0].name}`; $('climbbar').style.setProperty('--k', (n + 1) / 100); const m = $('storeys').lastElementChild; m.style.setProperty('--f', f - 1); e.classList.add('on'); void m.offsetWidth; m.style.setProperty('--f', f); sound.play('gong', .5);
}
function startRun() { sound.start(); G.train = null; G.run = fresh(); begin(0, true); }
function resume() { const s = saved(); if (!s) return startRun(); G.train = null; sound.start(); G.stage = s.stage; G.time = s.time || 0; G.run = revive(s); hero.hp = hero.maxHp; choose(() => { begin(s.stage, true); G.time = s.time || 0; }, s.stage / 5 | 0); }
/** What a saved place holds */
const keep = stage => { if (!G.auto && G.run) store.set(RUN, stage < TOTAL ? JSON.stringify({ stage, time: G.time, run: G.run }) : ''); };
/** After a boss: pick one of three, then go on. Does nothing when there is nothing to pick. */
function choose(then, at) {
  const run = G.run; if (!run || owed(run, at) < 1) return then(); const O = offer(run); if (G.auto) { take(run, O[Math.random() * O.length | 0]); return choose(then, at); }
  climbing(false); G.pick = { O, then, at, t: 0 }; const wake = O[0].kind && O[1]?.kind, n = owed(run, at); setMode('pick'); $('pickt').textContent = wake ? 'The tower wakes' : 'Choose an upgrade'; $('picks').textContent = wake ? `Level ${WAKE}. Pick the element you will fight with. You can learn the others later.` : n > 1 ? `${n} to choose` : `Level ${at} cleared`;
  $('cards').innerHTML = O.map((o, i) => { const c = card(run, o); return `<button data-p="${i}" class="${c.kind || ''}"><span class="sign" aria-hidden="true">${c.sign}</span><b>${c.name}</b><p>${c.line}</p><em>${c.sum}</em><small>${c.isNew ? 'New' : `Rank ${c.rank} of ${c.max}`}</small></button>`; }).join(''); $('cards').querySelectorAll('button').forEach((b, i) => b.onclick = () => picked(i)); $('cards').firstElementChild.focus({ preventScroll: true });
}
function picked(i) {
  const k = G.pick; if (!k || k.t > 0 || !k.O[i]) return; const c = k.O[i], wakes = c.kind && !G.run.el[c.kind]; take(G.run, c); grow(level()); keep(k.at * 5); sound.play(wakes ? 'awaken' : 'pick'); document.querySelectorAll('#cards button').forEach((b, j) => b.classList.toggle('taken', j === i)); $('pick').classList.add('gone'); k.t = wakes ? 2.3 : .45; if (wakes) { fx.awaken(c.kind, hero); hero.begin('show', REACT.victory, .3); }
}
const onward = () => { const k = G.pick; G.pick = null; $('pick').classList.remove('gone'); choose(k.then, k.at); };
/** Everything you carry, for the pause screen */
const carried = () => { const r = G.run; if (!r || G.train) return ''; return [...KINDS.filter(k => r.el[k]).map(k => [ELEMENT[k][0], ELEMENT[k][1], r.el[k], ELEMENT[k][4](r.el[k]), k]), ...Object.keys(UPS).filter(k => r.ups[k]).map(k => [UPS[k][0], UPS[k][1], r.ups[k], UPS[k][4](r.ups[k]), ''])].map(([s, n, k, t, c]) => `<li class="${c}" title="${t}"><span aria-hidden="true">${s}</span>${n} ${k}<small>${t}</small></li>`).join(''); };
/** Change to the next element you know */
function shift() { const r = G.run, K = KINDS.filter(k => r?.el[k]); if (K.length < 2) { if (r?.use) tip('You know one element so far.', 1500); return; } r.use = K[(K.indexOf(r.use) + 1) % K.length]; sound.play(r.use === 'lightning' ? 'zap' : r.use); flash(ELEMENT[r.use][1]); }
function retry() {
  sound.start(); begin(G.stage, false); hero.hp = hero.maxHp; hero.body.clean(); }
function lampIcons() { $('lamps').innerHTML = G.lit.map((l, i) => `<i class="${l ? 'on' : i === G.stage % 5 ? 'now' : ''}"></i>`).join(''); $('level').textContent = `Level ${level() + 1} of 100`; $('you').textContent = hero.o.name; }
function endGame(won) {
  $('say').classList.remove('on'); $('sub').classList.remove('on'); $('tip').classList.remove('on');
  setMode('end'); const old = +store.get(BEST), rec = won && !G.auto && (!old || G.time < old); if (rec) store.set(BEST, G.time); const beaten = won ? TOTAL : G.stage;
  $('endtitle').textContent = won ? 'Five hundred lanterns burn' : 'The rain takes you'; $('endtext').textContent = won ? `${hero.o.name} beat all five hundred. The tower is yours tonight.${rec ? ' That is your fastest clear.' : ''}` : `${foe.o.name} stopped you at level ${level() + 1}, fight ${G.stage % 5 + 1}. Your place is saved, so you can face ${foe.o.name} again.`; $('r1').textContent = fmt(G.time); $('r2').textContent = `${beaten} of ${TOTAL}`; $('r3').textContent = G.bestCombo; $('again').textContent = won ? 'Fight again from the gate' : `Face ${foe.o.name} again`; $('again').onclick = won ? startRun : retry; $('again').focus();
}
const pause = p => { if (p && G.mode === 'fight') { setMode('pause'); $('have').innerHTML = carried(); $('resume').focus(); } else if (!p && G.mode === 'pause') setMode('fight'); };

// ---------- input ----------
const keys = {}, touch = { x: 0, y: 0, block: false }; let buffer = null;
const press = a => { if (G.mode !== 'fight') return; if (G.phase === 'climb') { if (G.pt > .7) G.pt = 9; return; } if (G.phase === 'bow' && G.pt > .4) { G.pt = 9; G.named = true; } buffer = { a, t: .42 }; };
const KEY = { KeyJ: 'punch', KeyK: 'kick', KeyI: 'special', KeyU: 'special', Space: 'jump', ShiftLeft: 'dodge', ShiftRight: 'dodge' };
addEventListener('keydown', e => { if (e.target.matches?.('select')) return; if (G.mode === 'fight' && (e.code.startsWith('Arrow') || e.code === 'Space')) e.preventDefault(); keys[e.code] = true; if (e.repeat) return; if (KEY[e.code] && !(e.code === 'Space' && G.mode !== 'fight')) press(KEY[e.code]); if (e.code === 'Escape' || e.code === 'KeyP') { if ($('opts').classList.contains('open')) panel(false); else pause(G.mode === 'fight'); } if (G.mode === 'pick') { const i = ['1', '2', '3'].indexOf(e.key); if (i >= 0) picked(i); const L = [...document.querySelectorAll('#cards button')], j = L.indexOf(document.activeElement); if (e.code === 'ArrowRight' || e.code === 'KeyD') L[(j + 1) % L.length]?.focus(); if (e.code === 'ArrowLeft' || e.code === 'KeyA') L[(j + L.length - 1) % L.length]?.focus(); } if (e.code === 'KeyQ' && G.mode === 'fight') shift(); if (e.code === 'KeyT' && G.train) $('train').classList.toggle('open'); if (e.code === 'KeyM') setSound(sound.muted); if (G.mode === 'select') { if (e.code === 'ArrowRight' || e.code === 'KeyD') pickHero(G.hi + 1); if (e.code === 'ArrowLeft' || e.code === 'KeyA') pickHero(G.hi + 4); if (e.code === 'Escape') toTitle(); } if (e.code === 'Enter' && ready && e.target === document.body) { if (G.mode === 'title') { e.preventDefault(); toSelect(); } else if (G.mode === 'select') saved() ? resume() : startRun(); } });
addEventListener('keyup', e => keys[e.code] = false); addEventListener('blur', () => { for (const k in keys) keys[k] = false; if (!G.auto) pause(true); });
$('view').addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && G.mode === 'fight') press(e.button === 2 ? 'kick' : 'punch'); }); addEventListener('contextmenu', e => e.preventDefault());
if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch'); addEventListener('touchstart', () => document.body.classList.add('touch'), { once: true, passive: true });
document.querySelectorAll('[data-a]').forEach(b => { const a = b.dataset.a; b.addEventListener('pointerdown', e => { e.preventDefault(); if (a === 'block') touch.block = true; else press(a); }); for (const n of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(n, () => { if (a === 'block') touch.block = false; }); });
{ const s = $('stick'), k = s.firstElementChild, mv = e => { const r = s.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } touch.x = x; touch.y = y; k.style.transform = `translate(${x * 40}px,${y * 40}px)`; }, off = () => { touch.x = touch.y = 0; k.style.transform = ''; }; s.addEventListener('pointerdown', e => { s.setPointerCapture(e.pointerId); mv(e); }); s.addEventListener('pointermove', e => { if (s.hasPointerCapture(e.pointerId)) mv(e); }); s.addEventListener('pointerup', off); s.addEventListener('pointercancel', off); }
const padWas = {};
/** A gamepad moves through the menus too: d-pad or stick to choose, A to press, left and right to change a setting */
const menuWas = {}; function padMenu() {
  const p = navigator.getGamepads?.()[0]; if (!p) return; const now = { up: p.buttons[12]?.pressed || p.axes[1] < -.6, down: p.buttons[13]?.pressed || p.axes[1] > .6, left: p.buttons[14]?.pressed || p.axes[0] < -.6, right: p.buttons[15]?.pressed || p.axes[0] > .6, a: p.buttons[0]?.pressed, start: p.buttons[9]?.pressed, back: p.buttons[8]?.pressed }, hit = k => now[k] && !menuWas[k], was = { ...now };
  if (hit('start') && !replay.on && (G.mode === 'fight' || G.mode === 'pause')) pause(G.mode === 'fight'); if (hit('back') && G.train) { const o = $('train').classList.toggle('open'); G.padPanel = o; if (o) $('th').focus(); else $('view').focus(); }
  const box = G.train && G.padPanel && G.mode === 'fight' ? $('train') : G.mode === 'fight' || G.mode === 'load' ? null : $(G.mode); if (box) { const L = [...box.querySelectorAll('button,select')].filter(e => e.offsetParent !== null || e.getClientRects().length), i = L.indexOf(document.activeElement), e = L[i]; if (hit('down')) L[(i + 1) % L.length]?.focus(); if (hit('up')) L[(i - 1 + L.length) % L.length]?.focus(); if (e?.tagName === 'SELECT' && (hit('left') || hit('right'))) { const n = e.options.length, id = e.id; e.selectedIndex = (e.selectedIndex + (hit('right') ? 1 : n - 1)) % n; e.onchange({ target: e }); $(id).focus(); $('train').classList.add('open'); } else if (hit('left')) L[(i - 1 + L.length) % L.length]?.focus(); else if (hit('right')) L[(i + 1) % L.length]?.focus(); if (hit('a')) { padWas[0] = true; e ? e.click() : L[0]?.focus(); } }
  Object.assign(menuWas, was);
}
function readInput() {
  let x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + touch.x, y = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0) - touch.y, block = !!(keys.KeyL || touch.block); const p = navigator.getGamepads?.()[0]; if (p && !G.padPanel) { if (Math.hypot(p.axes[0], p.axes[1]) > .25) { x = p.axes[0]; y = -p.axes[1]; } block ||= p.buttons[4]?.pressed || p.buttons[5]?.pressed; [[2, 'punch'], [3, 'kick'], [0, 'jump'], [1, 'dodge'], [7, 'special']].forEach(([i, a]) => { const d = p.buttons[i]?.pressed; if (d && !padWas[i]) press(a); padWas[i] = d; }); }
  const r = V(1, 0, 0).applyQuaternion(camera.quaternion).setY(0).normalize(), f = V(r.z, 0, -r.x), w = r.multiplyScalar(x).addScaledVector(f, y), h = hero.forward; return { x: w.x * h.z - w.z * h.x, z: w.dot(h), block };
}
/** Turn a button into a move, judging by the school in use, where both fighters are and what came before */
function act(a, inp) {
  const h = hero, dist = h.pos.distanceTo(foe.pos), hit = h.state === 'attack' && h.t > h.blow.hit[0] && h.landed, S = h.school;
  if (h.state === 'air' || h.state === 'hit') { if ((a === 'jump' || a === 'dodge') && h.run >= 3 && h.focus >= 30) { h.focus -= 30; h.escape(); flash('Breakfall'); return true; } return false; }
  if (G.dodge > 0 && !h.up && (a === 'punch' || a === 'kick') && !(h.state === 'attack' && h.countering)) { h.combo = []; h.attack(a === 'kick' ? 'counterK' : 'counterP'); h.countering = true; brain.seen = h.id; brain.guard = 0; delete brain.slipAt; return true; } // the counter
  if (h.winded && a !== 'special') return false; // out of breath
  if (a === 'jump') { if (h.up ? !(h.jumps < (h.o.jumps || 1) && (h.state === 'jump' || hit)) : h.busy && !hit) return false; h.jump(inp.x, Math.abs(inp.x) + Math.abs(inp.z) < .2 && hit ? .5 : inp.z); return true; }
  if (a === 'dodge') { if (h.up || h.busy && !(h.state === 'attack' && h.t > h.blow.hit[1])) return false; const cued = cueLeft() > 0; h.dodge(inp.x, Math.abs(inp.x) + Math.abs(inp.z) < .2 ? -1 : inp.z); if (cued && h.dodgeGap > .55) h.sure = foe.id; return true; }
  const kick = a === 'kick';
  if (h.up && (h.state === 'jump' || h.state === 'attack' && h.t > h.move.next)) { // in the air
    if (a === 'special' || h.airN >= (h.o.airMax || 3)) return false; const n = h.airN, last = n === (h.o.airMax || 3) - 1; h.attack(kick && n === 0 && dist > 2 && foe.state !== 'air' && MOVES[S.fly].vy ? S.fly : last ? S.aE : kick ? S.aK[n % 2] : S.aP); return true;
  }
  if (!h.canChain() || h.up) return false; const guard = h.state === 'block', c = h.state === 'attack' ? h.combo : []; if (h.state !== 'attack') h.combo = [];
  if (a === 'special') { if (h.focus < 100) { tip('Focus is not full yet. Land hits and block at the last moment.', 1800); return true; } h.focus = 0; h.combo = []; h.attack(S.special); G.slow = Math.max(G.slow, .3); return true; }
  if (c.length >= 6 || c.at(-1) === (kick ? S.K[2] : S.P[3])) return false; const np = c.filter(n => S.P.includes(n)).length, nk = c.filter(n => S.K.includes(n)).length, far = MOVES[S.P[0]].reach + .75;
  h.attack(foe.state === 'air' && foe.y > .35 && dist < 2.4 ? kick ? S.aK[0] : S.aP // follow them up
    : guard ? kick ? S.gK : S.gP : inp.z < -.4 ? kick ? S.bK : S.bP : kick && dist > far && !c.length ? S.fly
    : kick ? np >= 2 ? S.launch : S.K[Math.min(2, nk + (np ? 1 : 0))] : nk >= 2 ? S.gP : nk ? S.bP : S.P[Math.min(3, np)]); return true;
}
const flash = s => { const e = $('style'); e.textContent = s; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); };

// ---------- impacts ----------
const tmp = V();
/** Something heavy meets the stone */
function shock(p, R = 2.4) { rings.add(p.x, p.z, R, .6, [.6, .46, .34]); rings.add(p.x, p.z, R * .6, .4); sound.play('boom'); sound.play('fall'); G.shake = Math.max(G.shake, Math.min(.7, R * .26)); film.punch.value = Math.max(film.punch.value, Math.min(.6, R * .22)); for (let i = 0; i < 40; i++) { const a = i / 40 * 6.283; drops.burst(V(p.x + Math.cos(a) * .4, .03, p.z + Math.sin(a) * .4), V(Math.cos(a), .7, Math.sin(a)), 4, 0, { speed: 4, size: .009, spread: .3, up: 1.5 }); } }
const SLOWCOST = 30;
/** A dodge pressed just before a blow lands slows the world and opens a counter. Dodging over and over does not count. */
/** Yellow ring: how long until a red blow lands (0 when there is none to answer). Any dodge started while it shows is a perfect one. */
const cueSpan = () => lerp(.48, .36, foe.o.glow ?? 0), redBlow = () => foe.state === 'attack' && (foe.move.heavy || foe.iron) && foe.t < foe.move.hit[0];
function cueLeft() {
  if (G.mode !== 'fight' || G.phase !== 'fight' || G.dodge > 0 || hero.up || hero.helpless || !redBlow() || hero.sure === foe.id || !threat(foe, hero.pos.distanceTo(foe.pos))) return 0;
  const h = foe.move.hit[0], left = Math.max(0, h - .05 - foe.t) / rateOf(foe) + Math.min(.05, h - foe.t) / (foe.o.speed || 1); return left < cueSpan() ? left : 0;
}
function evaded() {
  const sure = hero.sure === foe.id && foe.state === 'attack'; if (sure) { if (G.mode !== 'fight' || G.phase !== 'fight' || G.dodge > 0 || hero.helpless) return false; } else if (G.mode !== 'fight' || G.phase !== 'fight' || foe.state !== 'attack' || G.dodge > 0 || hero.up || hero.state !== 'dodge' && hero.state !== 'idle' || hero.clock - hero.dodgedAt > .45 || !(hero.dodgeGap > .55)) return false; const hard = foe.o.glow ?? 0, cost = SLOWCOST - hero.mods.cost;
  const d = V().subVectors(hero.pos, foe.pos).setY(0), l = d.length(); if (!sure && (foe.forward.dot(d.normalize()) < .3 || !foe.move.w.some(w => foe.t >= w.hit[0] - .02 && foe.t <= w.hit[1] && l < w.reach + 1.15))) return false;
  const early = !sure && hero.clock - hero.dodgedAt > lerp(.19, .12, hard); hero.dodgeGap = 0; if (early) return false; // safe, but not perfect
  hero.sure = 0; if (!sure && hero.focus < cost) { hero.focus = Math.min(100, hero.focus + 10); flash('Good dodge'); if ((G.taughtCost = (G.taughtCost || 0) + 1) < 4) tip(`Slow motion needs ${cost} Focus.`, 1600); return false; }
  hero.focus = Math.max(0, hero.focus - cost); hero.sta = Math.min(100, hero.sta + 18); G.dodge = lerp(1.0, .7, hard) * hero.mods.slow; magic.perfect(); G.slow = 0; foe.o.feint = Math.min(.8, foe.o.feint + .12); // they learn to vary their timing
  hero.countering = false; brain.plan = []; brain.riposte = 0; delete brain.slipAt; delete brain.parryAt; brain.guard = 0; sound.play('slow'); flash('Perfect dodge'); rings.add(hero.pos.x, hero.pos.z, 2.6, .5, [.35, .5, .8]); if ((G.taughtDodge = (G.taughtDodge || 0) + 1) < 5) tip('Hit back now: punch or kick.', 1500); return true;
}
/** Your upgrades, applied to one blow */
function sharpen(m, d) { const u = hero.mods, s = hero.stale, k = s * (m.special ? u.art : m.limb < 2 ? u.fist : u.kick) * (d.state === 'air' ? u.sky : 1) * (hero.hp < hero.maxHp / 3 ? u.tiger : 1); return { ...m, dmg: m.dmg * k, bal: m.bal * s * u.crush }; }
function contact(a, d) {
  if (a.state !== 'attack') return; const W = a.move.w; while (a.hitN < W.length && a.t > W[a.hitN].hit[1] + .01) a.hitN++; if (a.hitN >= W.length) return; const m = W[a.hitN]; if (a.t < m.hit[0]) return;
  const to = V().subVectors(d.pos, a.pos).setY(0), dist = to.length(), dy = d.y - a.y; if (m.wide && !a.quaked) { a.quaked = true; shock(a.pos, m.wide === true ? 4.2 : m.wide * 1.25); } if (m.quakes && !a.quaked && a.y < .5 && a.hitN === W.length - 1) { a.quaked = true; shock(a.pos, m.quakes); } if (dist > m.reach + .12 || (m.wide ? d.y > .5 && d.state !== 'air' : a.forward.dot(to.normalize()) < .45 || dy > 1.15 || dy < -1.05 || m.low && d.y > .28)) return;
  if (d.inv > 0) { if (!a.slipped) { a.slipped = true; if (d === hero && G.mode === 'fight') { if (!(G.dodge > 0)) evaded(); } } return; } if (d.helpless) return;
  const was = d.hp, near = a === hero ? sharpen(m, d) : m, first = !a.landed; a.landed = true; a.hitN++; if (m.wide) to.setY(0).normalize(); const p = strikePoint(a, d, m), dir = to.clone(), r = d.receive(a, near), pw = clamp(m.dmg / 16, m.part ? .26 : .4, 1.9); if (r === 'miss') return;
  if (m.side) { const f = a.forward; dir.addScaledVector(V(f.z, 0, -f.x), m.side * -.9).normalize(); }
  if (r === 'parry') { G.stop = .09; G.slow = Math.max(G.slow, .22); G.shake = Math.max(G.shake, .25); sound.play('parry'); drops.burst(p, dir.multiplyScalar(-1), 26, 0, { speed: 3.4, size: .007 }); if (d === hero) { hero.sta = Math.min(100, hero.sta + 15); hero.hp = Math.min(hero.maxHp, hero.hp + hero.maxHp * hero.mods.palm); magic.perfect(); tip('Perfect block. Hit back now.', 1300); } return; }
  if (r === 'block') { G.stop = .04; G.shake = Math.max(G.shake, .18 * pw); sound.play('block'); drops.burst(p, dir.multiplyScalar(-.6), 18, 0, { speed: 2.6, size: .007 }); drops.burst(p, dir, 2, 3, { speed: .7, size: .06, life: .5 }); return; }
  if (a === hero && a.stale < .6 && !G.read) { G.read = true; tip('They have read that move, so it hurts less. Mix in others.', 2600); } if (a === hero && G.train) noteHit(a.moveName, was - d.hp, m); a.owe = 0; const ko = d.hp <= 0; G.stop = ko ? .16 : m.part && m.dmg < 8 ? .022 : .045 + .045 * pw; if (a === hero && m.name && first) flash(m.name); if (a === hero && !ko && (m.launch && !m.part || a.moveName === 'flykick')) G.slow = Math.max(G.slow, .22); if (a === hero && a.countering) { G.dodge = 0; G.w = 0; G.stop = .13; G.slow = Math.max(G.slow, .42); film.punch.value = 1.2; G.shake = Math.max(G.shake, .8); } if (pw > 1) rings.add(d.pos.x, d.pos.z, 1.2 + pw * .5, .45); G.shake = Math.max(G.shake, .30 * pw + (ko ? .5 : 0)); film.punch.value = Math.max(film.punch.value, pw * .5); sound.play(m.special ? 'boom' : 'hit', .6 + pw * .4); if (ko) { G.slow = 1.5; sound.play('boom'); }
  drops.burst(p, dir, 16 * pw | 0, 0, { speed: 3.2, size: .008, spread: 1 }); drops.burst(p, dir, 2, 3, { speed: 1, size: .07, life: .5 });
  const bone = m.aim === 'head' ? B.head : m.aim === 'leg' ? B.kn + 5 : m.aim === 'belly' ? B.spine : B.chest, q = d.rig.q[bone].clone().invert(), l = p.clone().sub(d.rig.p[bone]).applyQuaternion(q).divideScalar(d.scale).add(d.rig.r[bone]), c = d.rig.r[bone].clone(); if (bone === B.head) c.y = 1.668; const n = l.clone().sub(c); n.setLength(bone === B.head ? .122 : .046); if (bone !== B.head) n.y = l.y - c.y > .15 ? .15 : l.y - c.y; const rp = c.add(n);
  { const w = dir.clone().applyQuaternion(q).normalize(), hd = bone === B.head, leg = m.aim === 'leg', big = clamp(m.dmg * (a.o.power || 1) / 15, .45, 1.9) * (m.part ? .6 : 1) * (ko ? 1.5 : 1), R = () => Math.random() - .5, j = V(R(), R(), R()); // the body bends where it was hit
    if (hd) { const o = V(0, 1.668, -.002), u = rp.clone().sub(o).normalize().addScaledVector(j, 1.1).normalize(); d.body.squash(w, .40 * big, .075 * big); d.body.dent(u.clone().multiplyScalar(.12).add(o), w, .070, .026 * big, .062, .075 * big); // caved in, and knocked out of round
      if (Math.random() < .6) { const v = V(u.y - u.z, u.z - u.x, u.x - u.y).normalize().multiplyScalar(Math.random() < .5 ? .75 : -.75).add(u).normalize(); d.body.dent(v.clone().multiplyScalar(.12).add(o), v, .05, .020 * big, .055, .02); } d.body.buckle(w, .045 * big, .004); } // swollen beside it
    else { const at = rp.clone().addScaledVector(j, .08); at.addScaledVector(w, -.045); d.body.dent(at, w, leg ? .080 : .115, .036 * big, .085, .12 * big); if (leg) d.body.snap(3, w, .13 * big, .024 * big); else { d.body.buckle(w, .14 * big, .030 * big); for (const i of [0, 1]) d.body.snap(i, w, -.055 * big, 0); } }
    d.outfit.hit(p, dir, clamp(big, .5, 1.8)); }
  if (G.blood) { const big = ko ? 2.4 : pw; drops.burst(p, dir, 190 * big | 0, 1, { speed: 3.2 + pw * 1.7, size: .0058, spread: .62, up: 1.7 }); drops.burst(p, V(dir.x * .5, .75, dir.z * .5), 46 * big | 0, 1, { speed: 2.9, size: .0092, spread: .5 }); drops.burst(p, dir, 16 * big | 0, 2, { speed: 2.2, size: .080, spread: .55, up: .4, life: .7 }); sound.play('blood', Math.min(1.4, big));
    d.body.stain(rp, .055 + .045 * pw); d.body.stain(rp.clone().add(V((Math.random() - .5) * .1, -.09 - Math.random() * .12, .01)), .022 + .022 * pw); if (Math.random() < .5 * pw) a.body.stain(a.rig.r[m.limb < 2 ? B.ha + m.limb * 5 : B.ft + (m.limb - 2) * 5].clone().add(V(0, -.04, .03)), .06);
    G.wounds.push({ f: d, bone, p: rp, t: ko ? 3.2 : .35 + pw * .5, rate: ko ? 200 : 90 * pw }); }
  if (a === hero) { hero.focus = Math.min(100, hero.focus + (m.special ? 0 : m.dmg * .95 * hero.mods.mind)); hero.hp = Math.min(hero.maxHp, hero.hp + (was - d.hp) * hero.mods.leech); G.combo++; G.comboT = 1.7; G.bestCombo = Math.max(G.bestCombo, G.combo); } else hero.focus = Math.min(100, hero.focus + m.dmg * .5 * hero.mods.mind);
  if (r === 'hit' && !ko) magic.struck(a, d, m, p, dir, was - d.hp, first);
}
/** Where a blow meets the body: usually the tip of the limb */
function strikePoint(a, d, m) { if (!m.body) return a.rig.tip[m.limb].clone(); const r = d.rig, q = (m.aim === 'head' ? r.p[B.head] : m.aim === 'leg' ? r.p[B.kn + 5] : m.aim === 'belly' ? r.p[B.spine] : r.p[B.chest]).clone(); if (m.aim !== 'leg') q.y += .08 * d.scale; return q.addScaledVector(V().subVectors(a.pos, d.pos).setY(0).normalize(), .1); }
function bleed(dt) { for (const w of G.wounds) { w.t -= dt; let n = w.rate * dt; n = (n | 0) + (Math.random() < n % 1 ? 1 : 0); w.f.rig.point(w.bone, w.p, tmp); for (let i = 0; i < n; i++) drops.add(tmp.x, tmp.y, tmp.z, (Math.random() - .5) * .9, Math.random() * 1.1, (Math.random() - .5) * .9, .005 + Math.random() * .006, 1, 2); if (w.f.state === 'ko' && w.f.t > .7 && Math.random() < dt * 12) floor.splat(tmp.x + (Math.random() - .5) * .22, tmp.z + (Math.random() - .5) * .22, .12 + Math.random() * .2, .6); } G.wounds = G.wounds.filter(w => w.t > 0); }
function heard(f) { for (const e of f.events) { if (e.k === 'step') { const p = f.feet[e.foot].plant, v = clamp(e.sp * .22, .25, 1); sound.play('step', v); drops.burst(V(p.x, .015, p.z), V(0, .7, 0), 5 + 9 * v | 0, 0, { speed: 1.0 + v, size: .0055, spread: 1, up: .5 }); } else if (e.k === 'effort') sound.play('whoosh', e.heavy ? 1.3 : .8); else if (e.k === 'leap') { sound.play('whoosh', 1); sound.play('step', .7); if (f.y < .2) { rings.add(f.pos.x, f.pos.z, .9, .4); drops.burst(V(f.pos.x, .02, f.pos.z), V(0, .8, 0), 26, 0, { speed: 2, size: .007, spread: 1.1 }); } } else if (e.k === 'land') { if (e.slam) { shock(f.pos, 2.2); if (G.blood) for (let i = 0; i < 5; i++) floor.splat(f.pos.x + (Math.random() - .5) * .8, f.pos.z + (Math.random() - .5) * .8, .1 + Math.random() * .2, .7); } else { sound.play('step', 1); rings.add(f.pos.x, f.pos.z, .6 + e.hard * .1, .4); drops.burst(V(f.pos.x, .02, f.pos.z), V(0, .6, 0), 12 + e.hard * 4 | 0, 0, { speed: 1.4 + e.hard * .2, size: .007, spread: 1.2 }); } } else if (e.k === 'dodge' || e.k === 'charge') sound.play(e.k); else if (e.k === 'winded') { sound.play('winded'); flash('Out of breath'); if ((G.taughtSta = (G.taughtSta || 0) + 1) < 4) tip('Out of stamina. Missed and blocked attacks tire you out.', 1600); } else if (e.k === 'surge') { G.shake = Math.max(G.shake, .4); rings.add(f.pos.x, f.pos.z, 1.8, .45, [.9, .12, .04]); if (G.mode === 'fight' && (G.taughtSurge = (G.taughtSurge || 0) + 1) < 5) tip('They push through your hits. Stop and dodge.', 1500); } else if (e.k === 'broken') { sound.play('boom', .6); if (G.mode === 'fight') tip(f === hero ? 'Your balance broke.' : 'Balance broken. Hit hard now.', 1400); } } f.events.length = 0; if (f.helpless && !f.thud && !f.up && f.t > .38) { f.thud = true; sound.play('fall'); G.shake = Math.max(G.shake, .3); drops.burst(V(f.pos.x, .02, f.pos.z), V(0, .8, 0), 46, 0, { speed: 2.4, size: .008, spread: 1.1 }); } if (!f.helpless) f.thud = false; if (f.state !== 'attack') f.slipped = f.quaked = f.countering = false; }
function streaks(dt) { // water flung off whatever is striking
  [hero, foe].forEach((f, k) => { if (f.state !== 'attack') return; const m = f.move, end = m.w.at(-1).hit[1]; if (f.t < m.hit[0] - .10 || f.t > end + .06) return; const c = m.special ? k ? [1.6, .25, .12] : [1.7, .95, .35] : k ? [.75, .55, .50] : [.62, .78, 1.0], n = m.multi ? [...new Set(m.w.map(w => w.limb))] : [f.blow.limb]; for (const l of n) trails.push(k * 4 + l, f.rig.tip[l], m.special ? 1 : m.dmg > 9 ? .75 : .5, c); }); trails.update(dt, camera); rings.update(dt);
}

// ---------- one step of the game ----------
let auto = null, glint = 0;
function update(raw) {
  if (replay.on) return replay.update(raw); // the fight stands still while its end is shown again
  if (G.dodge > 0) { G.dodge -= raw; hero.inv = Math.max(hero.inv, .12); if (hero.state === 'attack' && hero.countering && hero.t < hero.move.hit[1]) G.dodge = Math.max(G.dodge, .05); } G.w = damp(G.w || 0, G.dodge > 0 ? 1 : 0, G.dodge > 0 ? 26 : 9, raw);
  G.slow = Math.max(0, G.slow - raw); G.stop = Math.max(0, G.stop - raw); const dt = raw * (G.stop > 0 ? .04 : G.slow > 0 ? .30 : lerp(1, .13, G.w)), hdt = G.stop > 0 || G.slow > 0 ? dt : raw * lerp(1, hero.state === 'attack' ? .62 : .42, G.w); G.dt = dt; replay.begin(Math.max(dt, hdt)); const T = U.time.value += dt; if (G.mode === 'select') { G.pt += raw; demo(dt); } U.wind.value = .5 + .5 * Math.sin(T * .31) + .35 * Math.sin(T * .83);
  if (G.mode === 'fight' || G.mode === 'title') { G.pt += raw; let a = { x: 0, z: 0, block: false }, b = a;
    if (G.mode === 'title') { a = titlePilot.update(dt, foe); b = brain.update(dt, hero); hero.hp = Math.max(hero.hp, 90); foe.hp = Math.max(foe.hp, 90); hero.focus = Math.min(100, hero.focus + dt * 6); }
    else if (G.phase === 'climb') { if (G.pt > .25 && tower.n !== level()) tower.go(level()); G.stepT -= raw; if (G.stepT < 0) { G.stepT = .27; sound.play('step', .7); } if (G.pt > 2.9) { climbing(false); arrive(); } }
    else if (G.phase === 'bow') { if (!G.named && G.pt > 1.6) { G.named = true; say(foe.o.name, foe.o.say, 1700); } if (G.pt > (G.first ? 3.7 : 2.1)) { G.phase = 'fight'; hero.idle(.25); foe.idle(.25); say('Fight', '', 750); sound.play('gong'); if (!G.stage && !G.auto && !G.taught) { G.taught = true; lesson(); } } }
    else if (G.phase === 'fight') { G.time += raw; if (G.auto) a = (auto ||= new Autopilot(hero, G.auto)).update(dt, foe, G.dodge > 0); if (G.auto) { if (a.press) act(a.press, a); } else { a = readInput(); if (buffer) { buffer.t -= raw; if (act(buffer.a, a) || buffer.t < 0) buffer = null; } } b = brain.update(dt * magic.pace(foe), hero); if (G.train) training(dt); else
      if (foe.hp <= 0) { G.phase = 'won'; G.pt = 0; keep(G.stage + 1); if (!G.auto) store.set('top', Math.max(+store.get('top') || 0, level() + 1)); } else if (hero.hp <= 0) { G.phase = 'lost'; G.pt = 0; sound.play('low'); } }
    else if (G.phase === 'won') { const i5 = G.stage % 5; if (G.pt > 1.7 && !G.lit[i5] && !hero.up && !replay.due) { G.lit[i5] = 1; sound.play('light'); lampIcons(); say(i5 < 4 ? ['The first lantern burns', 'Two lanterns burn', 'Three lanterns burn', 'Four lanterns burn'][i5] : `Level ${level() + 1} cleared`, i5 < 4 ? 'You catch your breath.' : G.stage < TOTAL - 1 ? 'You grow stronger. So do they.' : '', 2200); hero.begin('show', REACT.victory, .3); hero.hp = Math.min(hero.maxHp, hero.hp + hero.maxHp * (.45 + hero.mods.mend)); hero.body.mend(.55); } if (G.pt > (i5 < 4 ? 3.9 : 5)) { if (G.stage < TOTAL - 1) { const n = G.stage + 1; choose(() => begin(n, false), n / 5 | 0); } else endGame(true); } }
    else if (G.phase === 'lost' && G.pt > 2.6) endGame(false);
    hero.update(hdt, foe, a); foe.update(dt * magic.pace(foe), hero, b); magic.update(dt); { const d = V().subVectors(foe.pos, hero.pos).setY(0), l = d.length() || .01, min = hero.helpless || foe.helpless ? .35 : .66; if (l < min && Math.abs(hero.y - foe.y) < .95) { d.multiplyScalar((min - l) / l * .5); hero.pos.sub(d); foe.pos.add(d); } }
    if (hero.sure) { if (foe.state !== 'attack' || hero.sure !== foe.id || hero.helpless) hero.sure = 0; else hero.inv = Math.max(hero.inv, .06); } contact(hero, foe); contact(foe, hero); if (!hero.sure || foe.t >= foe.move.hit[0]) evaded(); heard(hero); heard(foe); G.comboT -= dt; if (G.comboT < 0) G.combo = 0;
    if (foe.state === 'attack' && (foe.move.heavy || foe.iron) && foe.t < foe.move.hit[0] && G.mode === 'fight') { if (glint !== foe.id) { glint = foe.id; if (G.tips < 4) { G.tips++; tip('Red glow: you cannot block this. Dodge when the yellow ring shows.', 1900); } } }
  } else if (G.mode === 'end' || G.mode === 'pick') { if (G.pick?.t > 0 && (G.pick.t -= raw) <= 0) onward(); hero.update(dt, foe, { x: 0, z: 0 }); foe.update(dt, hero, { x: 0, z: 0 }); heard(hero); heard(foe); }
  for (const f of [hero, foe]) { if (f.outfit.stale && dt > .005) { f.outfit.stale = false; f.outfit.settle(); } f.outfit.update(f === hero ? hdt : dt, .8 + U.wind.value * 1.6); f.body.wash(dt); f.body.settle(f === hero ? hdt : dt); } if (G.blood) bleed(dt); fx.update(dt, camera, T); drops.update(dt); streaks(dt);
  // lightning
  G.bolt -= raw; if (G.bolt < 0) { G.bolt = 11 + Math.random() * 15; G.fl = 1; const d = 500 + Math.random() * 1300; setTimeout(() => sound.play('thunder', (1 - d / 2600) * (tower.F && !(tower.F.airy ?? tower.F.open) ? .4 : 1)), d); } G.fl = Math.max(0, (G.fl || 0) - raw * 1.7); const fl = G.fl > 0 ? G.fl ** 2 * (.55 + .45 * Math.sin(T * 71) * Math.sin(T * 43)) : 0; U.flash.value = (calm ? fl * .12 : fl) * tower.flash;
  sound.music(G.mode === 'fight' && G.phase === 'fight' ? .55 + .45 * (1 - Math.min(hero.hp / hero.maxHp, foe.hp / foe.maxHp)) : 0); if (G.mode === 'fight' && hero.hp < hero.maxHp * .28 && hero.hp > 0) { G.beat = (G.beat || 0) - raw; if (G.beat < 0) { G.beat = 1; sound.play('heart'); } }
  temple.big.forEach(l => { const want = l.i < 5 ? G.lit[l.i] : .55; l.w = damp(l.w, want, want > l.w ? 1.6 : 4, raw); }); temple.update(dt, T, U.wind.value);
  G.shake *= Math.exp(-6 * raw); film.punch.value *= Math.exp(-9 * raw); moveCamera(raw); replay.store(); if (replay.ready) { fx.clear(); replay.start(); }
}
const lesson = () => { const t = document.body.classList.contains('touch'); (t ? ['Tap Kick from far away for a flying kick.', 'Tap Jump, then Kick. Keep tapping for an air combo.', 'Punch, Punch, Kick throws them into the air. Keep hitting.', 'Hold Block. Block just before a hit lands to knock them open.', 'With some Focus, tap Dodge right before a hit lands. Time slows, so hit back.'] : ['Press K from far away for a flying kick.', 'Space jumps. Press K in the air, again and again.', 'J, J, K throws them into the air. Keep hitting.', 'Hold L to block. Block just before a hit lands to knock them open.', 'With some Focus, press Shift right before a hit lands. Time slows, so hit back.', 'When Focus fills, press I for your secret art.']).forEach((x, i) => setTimeout(() => G.mode === 'fight' && !G.stage && tip(x, 4300), 500 + i * 5200)); };

// ---------- training room ----------
const T0 = { dummy: 'stand', level: 0, endless: true, element: '' };
/** Practice for as long as you like. Nothing here touches the saved climb. */
function toTrain() {
  sound.start(); const old = G.train || { ...T0, ...(() => { try { return JSON.parse(store.get('train')) || {}; } catch { return {}; } })(), done: new Set(), home: G.hi }; G.auto = null; G.train = null; const n = clamp(old.level | 0, 0, 99) * 5 + (old.dummy === 'real' ? 4 : 0);
  G.run = sample(n / 5 | 0, old.element); begin(n, true, true); hero.reset(-1.1, 0, Math.PI / 2); hero.outfit.reset(); foe.reset(1.1, 0, -Math.PI / 2); foe.outfit.reset(); G.train = { ...old, combo: 0, last: 0, best: 0, hurtT: 9, lastDmg: 0 }; G.phase = 'fight'; G.lit = [1, 1, 1, 1, 1]; hero.idle(0); foe.idle(0); hero.deathless = foe.deathless = true;
  if (old.dummy !== 'real') { brain = Object.assign(new Brain(foe), { d: new Dummy(foe, old.dummy) }); brain.update = function (dt, h) { return this.d.update(dt, h); }; }
  $('say').classList.remove('on'); $('sub').classList.remove('on'); document.body.dataset.train = '1'; $('level').textContent = 'Training room'; $('foe').textContent = old.dummy === 'real' ? foe.o.name : 'Training partner'; G.train.school = null; trainPanel(); keepTrain();
}
const keepTrain = () => { const { dummy, level, endless, element } = G.train; store.set('train', JSON.stringify({ dummy, level, element, endless })); };
function training(dt) {
  const t = G.train; hero.tires = !t.endless; if (t.endless) { hero.sta = 100; hero.winded = false; hero.focus = 100; }
  for (const f of [hero, foe]) if (f.clock - f.lastHurt > 1.3 && f.hp < f.maxHp && !f.helpless && f.state !== 'air') { f.hp = Math.min(f.maxHp, f.hp + f.maxHp * dt * 1.6); if (f.hp >= f.maxHp) { f.body.mend(1); f.body.wash(1e4); } }
  t.hurtT += dt; if (G.comboT <= 0 && t.hurtT > 1.2 && t.combo) { t.last = t.combo; t.combo = 0; readout(); } if (t.school !== hero.school) { t.school = hero.school; moveRows(); }
}
function noteHit(move, dmg, m) { const t = G.train; t.combo += dmg; t.hits = G.combo + 1; t.lastDmg = dmg; t.best = Math.max(t.best, t.combo); t.hurtT = 0; readout(); if (!t.done.has(move)) { t.done.add(move); const e = document.querySelector(`#moves [data-m="${move}"]`); if (e) { e.classList.add('done'); sound.play('light', .5); progress(); } } }
const readout = () => { const t = G.train; $('tdmg').innerHTML = `<div><b>${Math.round(t.lastDmg)}</b><small>Last hit</small></div><div><b>${Math.round(t.combo || t.last)}</b><small>Combo</small></div><div><b>${Math.round(t.best)}</b><small>Best</small></div>`; };
const progress = () => { const all = [...document.querySelectorAll('#moves li')], n = all.filter(e => e.classList.contains('done')).length; $('tdone').textContent = n === all.length ? 'Every move landed. You know this style.' : `${n} of ${all.length} moves landed`; };
function moveRows() { const t = G.train, touch = document.body.classList.contains('touch'), S = hero.school, [p, k] = touch ? ['Punch', 'Kick'] : ['J', 'K']; $('tstyle').textContent = S.name; $('moves').innerHTML = moveList(S, p, k).map(([keys, m]) => `<li data-m="${m}" class="${t.done.has(m) ? 'done' : ''}"><span>${keys === 'Art' && !touch ? 'I' : touch ? keys.replace(/(Punch|Kick)( \1)+/g, s => `${s.split(' ')[0]} ×${s.split(' ').length}`) : keys}</span><em>${MOVES[m].name || m}</em></li>`).join(''); progress(); }
function trainPanel() { const t = G.train; $('tgo').textContent = document.body.classList.contains('touch') ? 'Training' : 'Training (T)'; $('th').value = G.hi; $('td').value = t.dummy; $('tl').value = t.level; $('tx').value = t.element || ''; $('te').value = t.endless ? '1' : '0'; readout(); moveRows(); $('train').classList.toggle('open', !document.body.classList.contains('touch') && innerWidth > 900); }
const setTrain = (k, v) => { G.train[k] = v; toTrain(); $('view').focus(); };

// ---------- camera ----------
let camCut = true, camA = 0, camD = 4, side = 1; const camM = V(), camY = { v: 1.2 };
let docked = null; /** With the training panel open, the fight moves over to the free part of the screen */
function dock() { const on = G.train && G.mode !== 'title' && innerWidth > 760 && $('train').classList.contains('open') ? `${innerWidth},${innerHeight}` : ''; if (on === docked) return; docked = on; on ? camera.setViewOffset(innerWidth, innerHeight, Math.min(170, innerWidth * .16), 0, innerWidth, innerHeight) : camera.clearViewOffset(); }
function moveCamera(dt) { dock();
  const mid = hero.pos.clone().add(foe.pos).multiplyScalar(.5), d = V().subVectors(foe.pos, hero.pos).setY(0), gap = d.length(), ax = Math.atan2(d.x, d.z), title = G.mode === 'title' || G.mode === 'load' || G.mode === 'select', end = G.mode === 'end' || G.mode === 'pick', T = U.time.value; let a, D, y = 1.12, look = .98, fov = 34;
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
  for (let i = 0; i < 7; i++) { const w = temple.big[i].w * fl(i), I = i < 5 ? tower.n < 0 ? 62 : 34 : 46; lamps[i].position.copy(U.lampP.value[temple.big[i].i]); lamps[i].color.setRGB(...warm); lamps[i].intensity = w * I; U.lampC.value[temple.big[i].i].set(...warm).multiplyScalar(w * I * .55); } U.lampC.value[7].set(1, .5, .19).multiplyScalar(34); scene.environmentIntensity = 1.6 + f * 3; tower.light(moon, hall, scene, f);
  const gl = replay.on ? null : fx.glow; if (gl && gl.k > 0) { lamps[6].position.copy(gl.pos); lamps[6].color.setRGB(...gl.col); lamps[6].intensity = gl.k * 16; } // fire and lightning borrow a lamp by the far wall
  if (replay.on) return; // it brings its own
  // heavy blows glow red on the way in
  const h = foe.state === 'attack' && (foe.move.heavy || foe.iron) && foe.t < foe.move.hit[1] ? smooth(0, .12, foe.t) : 0; for (const [q, k] of [[foe, h], [hero, hero.state === 'attack' && hero.move?.special ? .28 : 0]]) { const m = q.body.skinned[0].material, af = q.aff; if (!k && af) { const w = Math.min(1, af.t * 2.5); m.emissive.setRGB(...(af.kind === 'fire' ? [1, .32, .05] : af.kind === 'water' ? [.12, .45, 1] : [.6, .45, 1])); m.emissiveIntensity = w * (af.kind === 'fire' ? .10 + .05 * Math.sin(T * 17) : .07); continue; } if (q === foe && !k && (foe.o.glow || 0) > .5) { m.emissive.setRGB(...warm); m.emissiveIntensity = (foe.o.glow - .45) * .10 * (1 + .4 * Math.sin(T * 2.2)); continue; } m.emissive.setRGB(1, q === hero ? .45 : .06, q === hero ? .10 : .02); m.emissiveIntensity = k * (.45 + .2 * Math.sin(T * 40)); }
}
function reflect() {
  rcam.position.copy(camera.position); rcam.position.y *= -1; const d = camera.getWorldDirection(V()); d.y *= -1; rcam.up.set(0, 1, 0); rcam.lookAt(d.add(rcam.position)); rcam.projectionMatrix.copy(camera.projectionMatrix); rcam.updateMatrixWorld(); rcam.matrixWorldInverse.copy(rcam.matrixWorld).invert(); reflM.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(rcam.projectionMatrix).multiply(rcam.matrixWorldInverse);
  temple.floor.visible = false; rain.show(false); renderer.setRenderTarget(refl); renderer.render(scene, rcam); renderer.setRenderTarget(null); temple.floor.visible = true; rain.show(true);
}
/** The setting in use: chosen, or found by watching. tier is its name. */
let tier = 'low', watch = null, clock = null, blobs = null, eye = null, place = '', faces = 0, lamplit = '', busy = false, steps = 1;
/** Before anything is built: how strong is this machine? What was learned last time on the same graphics chip counts most. */
function sizeUp() {
  const g = guess(renderer); let was = null; try { was = JSON.parse(store.get('auto')); } catch { } const known = was && was.name === g.name && ORDER.includes(was.tier); watch = new Watch(known ? was.tier : g.tier, known ? clamp(+was.scale || 1, .6, 1) : 1); watch.first = g; clock = new Clock(renderer.getContext()); tier = qn === 'auto' ? watch.tier : qn; Q = QUAL[tier];
}
const remember = () => store.set('auto', JSON.stringify({ name: watch.first.name, tier: watch.tier, scale: +watch.scale.toFixed(2) }));
/** Compile every shader of this setting before it is needed, side by side where the browser can. The picture waits. */
function prepare() {
  busy = true; fx.warm(); arrange(); const f = film.warm(Q), jobs = []; renderer.setRenderTarget(film.main); jobs.push(renderer.compileAsync(scene, camera), renderer.compileAsync(f.list, film.cam)); renderer.setRenderTarget(null); jobs.push(renderer.compileAsync(f.last, film.cam));
  return Promise.race([Promise.all(jobs).catch(() => { }), new Promise(r => setTimeout(r, 6000))]).then(() => { busy = false; prev = performance.now(); watch.clear(1200); });
}
const people = () => [hero, foe], cast = [];
/** A new floor or a new setting: the right shaders on everything, who casts shadows, and a fresh picture for the wet stone to mirror */
function arrange() {
  place = `${tower.n} ${tier}`; dress([scene], Q.lite); cast.length = 0; const live = new Set([...heroes, ...foes].map(f => f.body.group)); const walk = o => { if (live.has(o)) return; if (o.isMesh) { const c = o.userData.cast ??= o.castShadow; if (c && o !== temple.floor) cast.push(o); o.castShadow = c && !Q.still && Q.sh > 0; } o.children.forEach(walk); }; walk(scene); faces = Q.cube ? 6 : 0;
}
/** One side of the picture of this level that the floor mirrors on the lighter settings. The first also draws the still shadows of the moon. */
function around() {
  const still = new Set([temple.yard, temple.dome, ...temple.big.map(l => l.g), ...Object.values(tower.made)]), hid = scene.children.filter(o => !o.isLight && o.visible && !still.has(o)), first = faces === 6; for (const o of hid) o.visible = false;
  if (first && Q.still) { for (const o of cast) o.castShadow = true; moon.shadow.needsUpdate = true; hall.shadow.autoUpdate = false; renderer.shadowMap.needsUpdate = true; }
  eye.rt.texture.generateMipmaps = faces === 1; renderer.setRenderTarget(eye.rt, 6 - faces); renderer.render(scene, eye.cams.children[6 - faces]); renderer.setRenderTarget(null); if (--faces === 0) AROUND.value = eye.rt.texture;
  if (first && Q.still) { for (const o of cast) o.castShadow = false; hall.shadow.autoUpdate = true; } for (const o of hid) o.visible = true;
}
/** Make sure what is about to be drawn exists, whatever the setting was when it was made */
function fit() { for (const f of people()) if (f.body.group.visible) { if (!f.body.skinned[0].geometry.attributes.position) f.body.grow(Q.mesh); if (f.outfit.k !== Q.cloth[2]) f.outfit.weave(Q.cloth[2]); } }
/** Sculpt the fighters nobody has met yet, a few milliseconds at a time. True when it worked. */
function tend(ms) { const t0 = performance.now(), next = foes[(G.stage + (G.mode === 'fight' ? 1 : 0)) % 5]; for (const f of [hero, foe, next, ...heroes, ...foes]) { if (f.body.made[Q.mesh]) { f.body.grow(Q.mesh); f.body.trim(Q.mesh); continue; } if (f.body.grow(Q.mesh, ms - (performance.now() - t0))) f.body.trim(Q.mesh); if (performance.now() - t0 > ms * .7) return true; } return performance.now() - t0 > 1; }
function draw(dt) {
  renderer.info.reset(); lights(); fit(); floor.update((G.dt ?? dt) * steps); BLOOD.value = floor.tex.value; if (place !== `${tower.n} ${tier}`) arrange();
  if (Q.planar) { renderer.shadowMap.needsUpdate = true; reflect(); } else { const lit = G.lit.join(''); if (lit !== lamplit && !faces) { lamplit = lit; faces = Q.cube ? 6 : 0; } if (!AROUND.value) while (faces) around(); else if (faces) around(); renderer.shadowMap.needsUpdate = Q.lamp > 0; blobs.update(people()); }
  renderer.setRenderTarget(film.main); renderer.render(scene, camera); film.exposure.value = 1.12; film.hurt.value = damp(film.hurt.value, G.mode === 'fight' ? smooth(.42, .05, hero.hp / hero.maxHp) * .8 + (hero.clock - (hero.lastHurt ?? -9) < .25 ? .45 : 0) : 0, 8, dt); film.drain.value = damp(film.drain.value, G.phase === 'lost' || G.phase === 'won' && G.pt < 1.6 ? .8 : (G.w || 0) * .6, G.w > .3 ? 14 : 5, dt); film.rush.value = G.mode === 'fight' ? (G.w || 0) * (calm ? .3 : 1) : 0; if (replay.on) replay.grade(film); film.render(camera, Math.max(.004, dt), Q);
}
function setQuality() {
  const to = qn === 'auto' ? watch.tier : qn; scale = qn === 'auto' ? watch.scale : 1; tier = to; Q = QUAL[tier]; FINE.k = Q.detail; tower.detail = Q.lite > 1 ? 0 : 1; fx.detail = [1, .75, .5, .25][Q.lite]; CLOTH.set(Q.cloth);
  for (const [l, s] of [[moon, Q.sh], [hall, Q.lamp]]) { l.shadow.map?.dispose(); l.shadow.map = null; l.castShadow = s > 0; if (s) l.shadow.mapSize.set(s, s); l.shadow.autoUpdate = true; } moon.shadow.autoUpdate = !Q.still;
  if (Q.cube) { eye ||= { cams: new THREE.CubeCamera(.2, 70, new THREE.WebGLCubeRenderTarget(16)) }; if (eye.size !== Q.cube) { eye.rt?.dispose(); AROUND.value = null; eye.size = Q.cube; eye.rt = new THREE.WebGLCubeRenderTarget(Q.cube, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); eye.cams.position.set(0, 1.4, 0); eye.cams.coordinateSystem = renderer.coordinateSystem; eye.cams.updateCoordinateSystem(); eye.cams.updateMatrixWorld(true); } }
  blobs ||= new Blobs(scene); blobs.m.visible = !Q.post; blobs.k = Q.lamp ? .62 : 1; floor.every = Q.post ? .10 : .30; rain.quality(Q.rain); film.steps.value = Q.steps; place = ''; resize(); if (ready) prepare();
}
function resize() {
  const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, Q.max * (Q.lite > 1 && w * h < 5e5 ? 1.6 : 1)), full = w * dpr * Q.px * h * dpr * Q.px, k = Q.px * Math.min(1, Math.sqrt(Q.area * 1e6 / full)) * scale, W = Math.max(2, Math.round(w * dpr * k)), H = Math.max(2, Math.round(h * dpr * k));
  renderer.setPixelRatio(1); Q.post ? renderer.setSize(Math.floor(w * dpr), Math.floor(h * dpr), false) : renderer.setSize(W, H, false); camera.aspect = w / h; camera.updateProjectionMatrix(); film.size(W, H, Q.msaa, Q); refl.setSize(Math.max(2, W * Q.planar | 0), Math.max(2, H * Q.planar | 0)); film.cut = true;
}
addEventListener('resize', () => ready && resize());

// ---------- buttons and HUD ----------
const panel = o => { const s = o ?? !$('opts').classList.contains('open'); $('opts').classList.toggle('open', s); $('optbtn').setAttribute('aria-expanded', s); }; $('optbtn').onclick = () => { panel(); if (G.mode === 'fight') pause(true); };
$('play').onclick = toSelect; $('restart').onclick = $('go').onclick = startRun; $('cont').onclick = resume; $('back').onclick = toTitle; document.querySelectorAll('[data-h]').forEach((b, i) => b.onclick = () => pickHero(i)); $('resume').onclick = () => { panel(false); pause(false); }; $('pausebtn').onclick = () => pause(true); $('quit').onclick = $('home').onclick = toTitle;
$('cue').addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); press('dodge'); });
$('climb').addEventListener('pointerdown', e => { e.preventDefault(); press('jump'); });
$('trainbtn').onclick = toTrain; $('tgo').onclick = () => $('train').classList.toggle('open'); $('treset').onclick = () => { G.train.done = new Set(); toTrain(); $('view').focus(); }; $('texit').onclick = toTitle; $('th').onchange = e => { setHero(+e.target.value); setTrain('done', new Set()); }; $('td').onchange = e => setTrain('dummy', e.target.value); $('tl').innerHTML = [...Array(10).keys(), 14, 19, 24, 29, 34, 39, 44, 49, 54, 59, 64, 69, 74, 79, 84, 89, 94, 99].map(i => `<option value="${i}">${i + 1}</option>`).join(''); $('tl').onchange = e => setTrain('level', +e.target.value); $('tx').onchange = e => setTrain('element', e.target.value); $('te').onchange = e => { G.train.endless = e.target.value === '1'; keepTrain(); $('view').focus(); };
$('quality').value = qn; $('quality').onchange = e => { qn = e.target.value; store.set('quality', qn); setQuality(); }; $('blood').value = G.blood ? '1' : '0'; $('blood').onchange = e => { G.blood = e.target.value === '1'; store.set('blood', e.target.value); if (!G.blood) { replay.clean(); floor.clear(); drops.clear(); G.wounds = []; for (const f of [hero, ...foes]) f.body.wash(1e4); } };
const setSound = on => { sound.mute(!on); store.set('sound', on ? 1 : 0); $('sound').value = on ? '1' : '0'; }; $('sound').value = sound.muted ? '0' : '1'; $('sound').onchange = e => setSound(e.target.value === '1');
const last = {}, css = (id, v) => { if (Math.abs((last[id] ?? -1) - v) > .002) { last[id] = v; $(id).style.transform = `scaleX(${v})`; } };
const cueP = V(); function cueHud() {
  const left = cueLeft(), on = left > 0, e = $('cue'); if (last.cue !== on) { last.cue = on; document.body.classList.toggle('cue', on); if (on && last.cueId !== foe.id) { last.cueId = foe.id; sound.play('cue'); } } if (!on) return;
  cueP.copy(foe.rig.p[B.chest]).project(camera); e.style.transform = `translate(${(cueP.x * .5 + .5) * innerWidth}px,${(.5 - cueP.y * .5) * innerHeight}px)`; e.firstElementChild.style.transform = `scale(${1 + left / cueSpan() * 1.1})`;
}
function hud() { cueHud(); { const r = G.run, k = (r?.use || '') + (r && KINDS.filter(q => r.el[q]).length > 1); if (last.el !== k) { last.el = k; const e = $('ellabel'); e.className = r?.use || ''; e.textContent = r?.use ? ELEMENT[r.use][1] + (k.endsWith('true') && !document.body.classList.contains('touch') ? ' (Q)' : '') : ''; } } [hero, foe].forEach((f, i) => { css('hp' + i, f.hp / f.maxHp); css(`hp${i}b`, f.hp / f.maxHp); css('bal' + i, Math.min(1, f.bal / 100)); $('bal' + i).parentElement.classList.toggle('hot', f.bal > 70); }); css('foc', hero.focus / 100); css('sta', hero.sta / 100); if (last.winded !== hero.winded) { last.winded = hero.winded; $('stam').classList.toggle('low', !!hero.winded); } const full = hero.focus >= 100; if (last.full !== full) { last.full = full; $('focus').classList.toggle('full', full); $('padsp').classList.toggle('full', full); $('foclabel').textContent = full ? document.body.classList.contains('touch') ? 'Art ready' : `Press I: ${MOVES[hero.school.special].name.toLowerCase()}` : 'Focus'; } if (last.combo !== G.combo) { last.combo = G.combo; if (G.combo > 1) $('combo').textContent = `${G.combo} hits`; $('combo').classList.toggle('on', G.combo > 1); } }
let prev = 0, ema = 16, still = 0;
/** A moment when changing the setting cannot spoil an exchange */
const lull = () => !replay.on && (G.mode !== 'fight' || G.phase === 'climb' && G.pt > .4 && G.pt < 1.8 || G.phase === 'bow' && G.pt < .4);
function frame(now) {
  requestAnimationFrame(frame); const raw = now - prev; prev = now; if (!ready || G.hold || busy && G.phase !== 'climb') return; const t0 = performance.now(); if (raw < 200) ema = lerp(ema, raw, .04); padMenu(); if (G.mode === 'pause') return watch.clear();
  // real time, however slow the drawing: a late frame is made up in several short steps, and only the last one moves the cloth
  const all = raw > 300 ? .034 : clamp(raw / 1000, .001, .15), n = Math.ceil(all / .0345 - 1e-6), mode = G.mode; for (let i = 0; i < n && G.mode === mode; i++) { CLOTH.skip = i < n - 1; update(all / n); } CLOTH.skip = false; if (busy) return;
  const hid = G.phase === 'climb' && G.mode === 'fight' && G.pt > .3 && G.pt < 2.7; if (hid && ++still % 6) { tend(6); if (qn === 'auto' && lull() && watch.step()) { remember(); setQuality(); } return; } // behind the picture of the tower nobody sees the fight
  steps = n; clock.start(); draw(all); clock.end(); steps = 1; hud(); const cost = performance.now() - t0, quiet = cost < 6 && raw < 18, made = tend(G.mode === 'fight' ? quiet ? 2.5 : 1 : 8), own = made ? performance.now() - t0 - cost : 0;
  if (qn !== 'auto' || hid || document.hidden) return; const say = watch.frame(raw > 19 ? Math.max(16.7, raw - own) : raw, cost, clock.ms); if (say) { scale = watch.scale; remember(); resize(); } if ((lull() || watch.mid > 70 && !replay.on) && watch.step()) { remember(); setQuality(); }
}
// for testing: hold the loop, step it by hand, let the autopilot play
$('ellabel').addEventListener('pointerdown', e => { e.preventDefault(); shift(); });
window.__game = { G, get magic() { return magic; }, get fx() { return fx; }, HARD, choose, picked, sample, stats, grow, shift, get replay() { return replay; }, get sound() { return sound; }, get outfits() { return [hero.outfit, foe.outfit]; }, U, padMenu, readInput, film, renderer, scene, camera, MOVES, get training() { return G.train; }, toTrain, STYLES, get floor() { return floor; }, get drops() { return drops; }, get temple() { return temple; }, get tower() { return tower; }, begin, startRun, toTitle, cue: cueLeft, toSelect, pickHero, setHero, act, resume, retry, press, keys, moon, hall, lamps, get hero() { return hero; }, get foe() { return foe; }, get brain() { return brain; }, get ms() { return ema; }, get scale() { return scale; }, get tier() { return tier; }, get watch() { return watch; }, get clock() { return clock; }, get busy() { return busy; }, tend, set auto(v) { G.auto = v; auto = null; }, set pilot(p) { G.auto = 1; auto = p; }, step(n, dt = 1 / 60) { for (let i = 0; i < n; i++) update(dt); }, draw(dt = 1 / 60) { draw(dt); hud(); }, set cut(v) { camCut = v; } };
boot().then(() => requestAnimationFrame(frame)).catch(e => { console.error(e); $('loadmsg').textContent = 'The game could not start: ' + e.message; });
