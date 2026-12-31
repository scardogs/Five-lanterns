// All sound is synthesised: rain, thunder, strikes, footsteps, gong, drums and a plucked guqin.
export class Sound {
  constructor() { this.muted = false; this.beat = 0; this.tension = 0; }
  start() {
    if (this.c) { this.c.resume(); return; } let c; try { c = this.c = new AudioContext(); } catch { return; } const M = this.m = c.createGain(); M.gain.value = this.muted ? 0 : .75; const k = c.createDynamicsCompressor(); k.threshold.value = -16; k.ratio.value = 5; M.connect(k).connect(c.destination);
    const nb = this.nb = c.createBuffer(1, c.sampleRate * 3, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = c.createBuffer(2, c.sampleRate * 1.8, c.sampleRate); for (const ch of [0, 1]) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.exp(-i / c.sampleRate * 3.6); } this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = .30; this.rev.connect(rg).connect(M);
    const loop = (type, f, q, g) => { const s = c.createBufferSource(); s.buffer = nb; s.loop = true; s.playbackRate.value = .8 + Math.random() * .4; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const a = c.createGain(); a.gain.value = g; s.connect(b).connect(a).connect(M); s.start(); return a; }; loop('highpass', 3200, .3, .040); loop('bandpass', 900, .5, .050); loop('lowpass', 220, .4, .11);
    this.next = c.currentTime + 1;
  }
  noise(t, dur, type, f0, f1, g, q = .8, wet = 0) { const c = this.c, s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.nb; b.type = type; b.Q.value = q; b.frequency.setValueAtTime(f0, t); b.frequency.exponentialRampToValueAtTime(f1, t + dur); a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(b).connect(a).connect(this.m); if (wet) a.connect(this.rev); s.start(t, Math.random() * 2); s.stop(t + dur + .02); return a; }
  tone(t, dur, f0, f1, g, type = 'sine', wet = 0) { const c = this.c, o = c.createOscillator(), a = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur * .7); a.gain.setValueAtTime(.0001, t); a.gain.exponentialRampToValueAtTime(g, t + .004); a.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(a).connect(this.m); if (wet) a.connect(this.rev); o.start(t); o.stop(t + dur + .02); }
  play(k, v = 1) {
    if (!this.c || this.muted) return; const t = this.c.currentTime + .001, r = (.9 + Math.random() * .2) * (this.bend || 1); // bend: lower, for the replay
    if (k === 'whoosh') { const a = this.noise(t, .20, 'bandpass', 420 * r, 1500 * r, .22 * v, 1.4); a.gain.setValueAtTime(.001, t); a.gain.linearRampToValueAtTime(.24 * v, t + .08); a.gain.exponentialRampToValueAtTime(.001, t + .2); }
    else if (k === 'hit') { this.tone(t, .17, 170 * r, 46, .75 * v); this.noise(t, .07, 'bandpass', 2300 * r, 700, .55 * v, .7, 1); this.noise(t, .16, 'lowpass', 900, 120, .5 * v); }
    else if (k === 'blood') { this.noise(t + .015, .20, 'bandpass', 1500 * r, 420, .24 * v, 2.2); this.noise(t + .06, .22, 'highpass', 2600, 1700, .07 * v); }
    else if (k === 'block') { this.tone(t, .09, 330 * r, 120, .34, 'triangle'); this.noise(t, .06, 'bandpass', 1300, 600, .34, 1); }
    else if (k === 'swing') { const a = this.noise(t, .26, 'bandpass', 900 * r, 3400 * r, .2 * v, 2.6); a.gain.setValueAtTime(.001, t); a.gain.linearRampToValueAtTime(.26 * v, t + .10); a.gain.exponentialRampToValueAtTime(.001, t + .26); this.tone(t + .03, .22, 2100 * r, 3300 * r, .012 * v, 'sine', 1); }
    else if (k === 'swingwood') { const a = this.noise(t, .24, 'bandpass', 260 * r, 900 * r, .3 * v, 1.8); a.gain.setValueAtTime(.001, t); a.gain.linearRampToValueAtTime(.42 * v, t + .10); a.gain.exponentialRampToValueAtTime(.001, t + .24); }
    else if (k === 'chain') { for (let i = 0; i < 6; i++) this.tone(t + i * .022, .05, (2600 + Math.random() * 1800) * r, 2200, .022 * v, 'square'); this.noise(t, .16, 'highpass', 3800, 5200, .07 * v); }
    else if (k === 'slash') { this.noise(t, .05, 'highpass', 5200 * r, 2600, .42 * v, .7, 1); this.noise(t + .015, .22, 'bandpass', 2600 * r, 480, .50 * v, 1.6); this.tone(t, .12, 210 * r, 60, .45 * v); this.tone(t, .20, 3900 * r, 3300 * r, .022 * v, 'sine', 1); }
    else if (k === 'thwack') { this.tone(t, .10, 520 * r, 190, .42 * v, 'triangle'); this.tone(t, .20, 150 * r, 44, .75 * v); this.noise(t, .05, 'bandpass', 1800 * r, 900, .5 * v, 1, 1); }
    else if (k === 'clang') { for (const [f, g] of [[1610, .10], [2370, .085], [3720, .06], [5130, .035]]) this.tone(t, .55 + Math.random() * .2, f * r, f * r * .992, g * v, 'triangle', 1); this.noise(t, .035, 'highpass', 4500, 3000, .42 * v, .7, 1); }
    else if (k === 'clack') { this.tone(t, .09, 880 * r, 420, .36 * v, 'triangle', 1); this.tone(t, .07, 1420 * r, 900, .14 * v, 'square'); this.noise(t, .04, 'bandpass', 2400, 1200, .3 * v); }
    else if (k === 'draw') { const a = this.noise(t, .30, 'bandpass', 2600, 6800, .2 * v, 5, 1); a.gain.setValueAtTime(.001, t); a.gain.linearRampToValueAtTime(.24 * v, t + .16); a.gain.exponentialRampToValueAtTime(.001, t + .3); this.tone(t + .16, .6, 3150 * r, 3120 * r, .03 * v, 'sine', 1); }
    else if (k === 'slow') { this.tone(t, 1.0, 190 * r, 46, .34 * v, 'sine', 1); this.tone(t, .8, 1480, 520, .035 * v, 'sine', 1); this.noise(t, .7, 'bandpass', 2400, 180, .22 * v); }
    else if (k === 'winded') { this.noise(t, .30, 'bandpass', 700, 1500, .16 * v, 1.2); this.noise(t + .36, .42, 'bandpass', 1300, 480, .16 * v, 1.2); }
    else if (k === 'parry') { for (const f of [1250, 1874, 2790]) this.tone(t, .5, f * r, f * r * .995, .10, 'sine', 1); this.noise(t, .05, 'highpass', 3000, 2000, .3); }
    else if (k === 'step') { this.noise(t, .11, 'bandpass', 1100 * r, 480, .10 * v, 1); this.tone(t, .06, 95, 50, .12 * v); }
    else if (k === 'fall') { this.tone(t, .30, 105, 36, .8); this.noise(t, .34, 'lowpass', 1300, 180, .5, .7, 1); }
    else if (k === 'dodge') this.noise(t, .22, 'bandpass', 700, 300, .16, .9); else if (k === 'charge') { this.tone(t, .5, 70, 220, .3, 'triangle', 1); }
    else if (k === 'boom') { this.tone(t, .8, 90, 26, 1, 'sine', 1); this.noise(t, .5, 'lowpass', 2400, 90, .8, .7, 1); }
    else if (k === 'gong') for (const [m, g] of [[1, .32], [1.48, .16], [2.09, .14], [2.56, .10], [3.41, .06], [4.2, .04]]) this.tone(t, 3.6 / Math.sqrt(m), 104 * m, 101 * m, g * v, 'sine', 1);
    else if (k === 'light') { const a = this.noise(t, 1.2, 'lowpass', 300, 1500, .3); a.gain.setValueAtTime(.001, t); a.gain.linearRampToValueAtTime(.32, t + .15); a.gain.exponentialRampToValueAtTime(.001, t + 1.2);[0, 1, 2, 3].forEach(i => this.pluck(t + .15 + i * .14, [220, 277, 330, 440][i], .32)); }
    else if (k === 'thunder') { this.noise(t, 3.4, 'lowpass', 420, 38, 1.0 * v, .6, 1); this.noise(t + .25, 2.6, 'lowpass', 180, 40, .9 * v, .6); }
    else if (k === 'heart') { this.tone(t, .13, 62, 40, .5); this.tone(t + .19, .15, 55, 36, .38); }
    else if (k === 'swell') { const a = this.noise(t, 2.2, 'bandpass', 120, 900, .22, 1.1, 1); a.gain.setValueAtTime(.001, t); a.gain.exponentialRampToValueAtTime(.20 * v, t + 1.9); a.gain.exponentialRampToValueAtTime(.001, t + 2.2); this.tone(t, 2.2, 44, 66, .30 * v, 'triangle', 1); }
    else if (k === 'freeze') { this.tone(t, 1.6, 74, 24, 1 * v, 'sine', 1); this.noise(t, .9, 'lowpass', 1800, 60, .7 * v, .6, 1); for (const m of [1, 1.48, 2.09]) this.tone(t, 2.6 / m, 78 * m, 75 * m, .16 * v / m, 'sine', 1); }
    else if (k === 'low') [0, 1, 2].forEach(i => this.pluck(t + i * .42, [146, 130, 98][i], .4));
  }
  pluck(t, f, g) { const c = this.c, n = Math.round(c.sampleRate / f), L = c.sampleRate * 2, b = c.createBuffer(1, L, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * .8; for (let i = n; i < L; i++) d[i] = (d[i - n] * .5 + d[i - n + 1 < i ? i - n + 1 : i - n] * .5) * .9965; const s = c.createBufferSource(), a = c.createGain(), q = c.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = 2400; s.buffer = b; a.gain.setValueAtTime(g, t); a.gain.exponentialRampToValueAtTime(.001, t + 2); s.connect(q).connect(a).connect(this.m); a.connect(this.rev); s.start(t); }
  /** Music: sparse guqin while calm, war drums as the fight tightens */
  music(level) {
    if (!this.c || this.muted) return; const c = this.c; if (this.next < c.currentTime - 1) this.next = c.currentTime; const S = [110, 130.8, 146.8, 164.8, 196, 220, 261.6, 293.7]; while (this.next < c.currentTime + .15) { const t = this.next, b = this.beat++ % 16; if (level > 0) { const hit = [1, 0, 0, .5, 0, 0, .8, 0, 1, 0, .4, 0, .7, 0, .5, .5][b]; if (hit) { this.tone(t, .32, 92, 48, .30 * hit * level); this.noise(t, .05, 'lowpass', 700, 200, .12 * hit * level); } if (b % 4 === 2 && level > .6) this.noise(t, .035, 'highpass', 5200, 4200, .03); } if ((level > 0 ? b % 8 === 0 : b % 5 === 0) && Math.random() < .7) this.pluck(t, S[Math.random() * S.length | 0], .13); this.next += level > 0 ? .19 - .03 * level : .42; }
  }
  mute(m) { this.muted = m; if (this.c) this.m.gain.setTargetAtTime(m ? 0 : .75, this.c.currentTime, .03); }
}
