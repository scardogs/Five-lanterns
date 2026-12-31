// Blood on the ground, flying drops, rain, splashes, falling leaves.
import * as THREE from 'three';
import { U, NOISE, LAMPS, rng } from './shared.js';
const LIT = `uniform vec3 lampP[${LAMPS}],lampC[${LAMPS}];uniform float flash;vec3 glow(vec3 p){vec3 s=vec3(.030,.042,.062)+flash*vec3(.5,.6,.8);for(int i=0;i<${LAMPS};i++){vec3 d=lampP[i]-p;s+=lampC[i]*.034/(dot(d,d)+.6);}return s;}`;
const lit = { lampP: U.lampP, lampC: U.lampC, flash: U.flash, time: U.time };
const inst = (n, attrs) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); for (const [k, s] of attrs) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * s), s)); g.instanceCount = n; return g; };

/** A picture of the courtyard floor seen from above. Red is painted in where drops land; rain slowly thins and spreads it. */
export const FLOOR = 8;
export class BloodFloor {
  constructor(r) {
    this.r = r; const T = () => new THREE.WebGLRenderTarget(1024, 1024, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false }); this.a = T(); this.b = T(); this.tex = { value: this.a.texture }; this.q = []; this.wait = 0; this.every = .10; this.wet = false; this.cam = new THREE.Camera(); const N = this.N = 256;
    this.fade = new THREE.Scene(); this.fm = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: 1 }, time: U.time }, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `varying vec2 u;uniform sampler2D t;uniform float k;${NOISE}void main(){float e=1./1024.;vec2 w=(vec2(n2(u*60.),n2(u*60.+9.))-.5)*e*1.6;float c=texture2D(t,u).r,b=(texture2D(t,u+w+vec2(e,0)).r+texture2D(t,u+w-vec2(e,0)).r+texture2D(t,u+w+vec2(0,e)).r+texture2D(t,u+w-vec2(0,e)).r)*.25;gl_FragColor=vec4(max(0.,mix(c,b,.05)*k-.00012),0.,0.,1.);}` }); const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.fm); q.frustumCulled = false; this.fade.add(q);
    this.geo = inst(N, [['s', 4], ['d', 4]]); this.splats = new THREE.Scene(); const m = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: 'attribute vec4 s,d;varying vec2 p;varying float a,sd;void main(){p=position.xy*1.6;a=s.w;sd=d.w;vec2 x=d.xy,y=vec2(-x.y,x.x);vec2 q=s.xy+(x*p.x*d.z+y*p.y)*s.z;gl_Position=vec4(q/8.,0.,1.);}',
      fragmentShader: `varying vec2 p;varying float a,sd;${NOISE}void main(){float r=length(p),an=atan(p.y,p.x);float e=.55+.34*n2(vec2(an*2.2+sd*9.,sd*7.))+.22*(n2(p*5.+sd*31.)-.5);float v=smoothstep(e,e-.10,r);vec2 c=floor(p*5.),f=fract(p*5.)-.5;float h=h12(c+sd*77.);v=max(v,step(.80,h)*smoothstep(.30*h12(c+sd*13.),.0,length(f))*step(r,1.45));gl_FragColor=vec4(v*a,0.,0.,1.);}` })); m.frustumCulled = false; this.splats.add(m); this.clear();
  }
  clear() { for (const t of [this.a, this.b]) { this.r.setRenderTarget(t); this.r.setClearColor(0, 1); this.r.clear(); } this.r.setRenderTarget(null); this.q.length = 0; this.wet = false; }
  splat(x, z, size, alpha = .8, dx = 1, dz = 0, stretch = 1) { if (this.q.length < this.N && Math.abs(x) < FLOOR && Math.abs(z) < FLOOR) { const l = Math.hypot(dx, dz) || 1; this.q.push([x, z, size, alpha, dx / l, dz / l, stretch, Math.random()]); } }
  update(dt) {
    if (!this.q.length && !this.wet) { this.wait = 0; return; } this.wait += dt; const auto = this.r.autoClear; this.r.autoClear = false;
    if (this.wait > this.every) { this.fm.uniforms.t.value = this.a.texture; this.fm.uniforms.k.value = Math.exp(-this.wait * .020); this.r.setRenderTarget(this.b); this.r.render(this.fade, this.cam);[this.a, this.b] = [this.b, this.a]; this.tex.value = this.a.texture; this.wait = 0; }
    if (this.q.length) { this.wet = true; const S = this.geo.attributes.s, D = this.geo.attributes.d; this.q.forEach((q, i) => { S.array.set(q.slice(0, 4), i * 4); D.array.set(q.slice(4), i * 4); }); S.needsUpdate = D.needsUpdate = true; this.geo.instanceCount = this.q.length; this.q.length = 0; this.r.setRenderTarget(this.a); this.r.render(this.splats, this.cam); }
    this.r.setRenderTarget(null); this.r.autoClear = auto;
  }
}

const N = 5000;
/** Flying drops: blood (kind 1), water (kind 0), soft mist (kind 2 red, 3 white) and hot sparks (kind 4) */
export class Drops {
  constructor(scene, floor) {
    this.floor = floor; this.p = new Float32Array(N * 3); this.v = new Float32Array(N * 3); this.s = new Float32Array(N); this.k = new Uint8Array(N); this.life = new Float32Array(N); this.max = new Float32Array(N); this.next = 0; this.live = 0;
    const g = this.g = inst(N, [['ip', 3], ['iv', 3], ['ia', 4]]); for (const a of ['ip', 'iv', 'ia']) g.attributes[a].setUsage(THREE.DynamicDrawUsage);
    // blood is solid (it writes depth, so the lens keeps it sharp); water and mist are see-through
    const make = solid => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: !solid, depthWrite: solid, side: THREE.DoubleSide, defines: { SOLID: solid ? 1 : 0 }, uniforms: { ...lit }, vertexShader: `attribute vec3 ip,iv;attribute vec4 ia;varying vec2 q;varying vec3 L;varying vec2 a;varying float asp;${LIT}void main(){q=position.xy;a=ia.yz;L=glow(ip);vec4 c=viewMatrix*vec4(ip,1.);float near=smoothstep(.5,1.6,-c.z);vec3 v=(viewMatrix*vec4(iv,0.)).xyz;float sp=length(v.xy);vec2 d=sp>.05?v.xy/sp:vec2(0.,1.);float st=ia.y>1.5&&ia.y<3.5?1.:1.+min(sp*.75,7.);asp=st;c.xy+=(d*q.y*st+vec2(-d.y,d.x)*q.x*(1.-.45*step(ia.y,1.5)*max(0.,q.y)))*ia.x*near;gl_Position=projectionMatrix*c;}`,
      fragmentShader: `varying vec2 q;varying vec3 L;varying vec2 a;varying float asp;${NOISE}void main(){float r=length(q);if(r>1.)discard;float k=a.x;if(k>3.5){if(SOLID==1)discard;gl_FragColor=vec4(mix(vec3(9.,2.2,.35),vec3(12.,8.,4.),a.y),(1.-r)*a.y);return;}if((k>.5&&k<1.5)!=(SOLID==1))discard;if(k>1.5){float m=(1.-r);m*=m*(.4+n2(q*2.6+a.y*3.));vec3 c=k<2.5?vec3(.50,.012,.008):vec3(.8,.86,.95);gl_FragColor=vec4(c*(L*2.2+(k<2.5?.10:0.)),m*a.y*(k<2.5?.62:.16));return;}
        float z=sqrt(1.-r*r);vec3 n=vec3(q.x,q.y/asp,z);float hi=pow(max(dot(normalize(n),normalize(vec3(.35,.55,.75))),0.),28.);if(k>.5){vec3 l=L*2.6+.10;vec3 c=vec3(.95,.012,.008)*l*(.35+.9*z)+l*hi*1.5;gl_FragColor=vec4(c,1.);}else{gl_FragColor=vec4(L*(.35+hi*3.+pow(r,4.)*.7),a.y*(.16+hi+.35*pow(r,3.)));}}` })); m.frustumCulled = false; m.renderOrder = 5; scene.add(m); }; make(true); make(false);
  }
  add(x, y, z, vx, vy, vz, size, kind, life = 2) { const i = this.next; this.next = (i + 1) % N; this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z; this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz; this.s[i] = size; this.k[i] = kind; this.life[i] = this.max[i] = life; }
  /** A burst from point p along direction d */
  burst(p, d, n, kind, { speed = 4, spread = .7, size = .012, up = 1.2, life = 2 } = {}) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, u = Math.random() * 2 - 1, q = Math.sqrt(1 - u * u), s = speed * (.25 + Math.random() ** 1.6 * 1.25), k = spread * Math.random() ** .7; this.add(p.x + (Math.random() - .5) * .04, p.y + (Math.random() - .5) * .04, p.z + (Math.random() - .5) * .04, (d.x + Math.cos(a) * q * k) * s, (d.y + u * k) * s + up * Math.random(), (d.z + Math.sin(a) * q * k) * s, size * (.45 + Math.random() ** 3 * 1.9), kind, life); } }
  clear() { this.life.fill(0); this.idle = false; }
  update(dt) {
    if (this.idle && this.next === this.seen && this.life === this.of) { this.g.instanceCount = 0; return; }
    const { p, v, s, k, life } = this, P = this.g.attributes.ip.array, Q = this.g.attributes.iv.array, A = this.g.attributes.ia.array; let n = 0;
    for (let i = 0; i < N; i++) { if (life[i] <= 0) continue; life[i] -= dt; const j = i * 3, mist = k[i] > 1 && k[i] < 4, drag = Math.exp(-(mist ? 3.2 : .7) * dt); v[j] *= drag; v[j + 1] = v[j + 1] * drag - (mist ? .5 : 9.8) * dt; v[j + 2] *= drag; p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt; if (mist) s[i] += dt * .5 * (1 + s[i]);
      if (p[j + 1] < .005 && !mist) { if (k[i] === 1) { const h = Math.hypot(v[j], v[j + 2]); this.floor.splat(p[j], p[j + 2], s[i] * (5 + Math.random() * 6), .9, v[j], v[j + 2], 1 + Math.min(1.8, h * .4)); } life[i] = 0; continue; }
      P[n * 3] = p[j]; P[n * 3 + 1] = p[j + 1]; P[n * 3 + 2] = p[j + 2]; Q[n * 3] = v[j]; Q[n * 3 + 1] = v[j + 1]; Q[n * 3 + 2] = v[j + 2]; A[n * 4] = s[i]; A[n * 4 + 1] = k[i]; A[n * 4 + 2] = k[i] > 1 ? Math.max(0, life[i] / this.max[i]) : Math.min(1, life[i] * 4); n++; }
    this.g.instanceCount = this.live = n; this.idle = !n; this.seen = this.next; this.of = this.life; for (const a of ['ip', 'iv', 'ia']) { const b = this.g.attributes[a]; b.clearUpdateRanges(); b.addUpdateRange(0, n * b.itemSize); b.needsUpdate = true; }
  }
}

export class Rain {
  constructor(scene, leafTex) {
    const r = rng(3), add = (g, vs, fs, extra = {}, blend = THREE.AdditiveBlending) => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: blend, side: THREE.DoubleSide, uniforms: { ...lit, wind: U.wind, ...extra }, vertexShader: vs, fragmentShader: fs })); m.frustumCulled = false; m.renderOrder = 4; scene.add(m); return m; }, fill = (g, k, f) => { const a = g.attributes[k].array; for (let i = 0; i < a.length; i++) a[i] = f(i); };
    this.streaks = inst(9000, [['sd', 4]]); fill(this.streaks, 'sd', r);
    const HEAD = `uniform float time,wind;${NOISE}${LIT}varying vec3 L;varying vec2 q;varying float a;`;
    this.list = [add(this.streaks, `attribute vec4 sd;${HEAD}void main(){vec3 B=vec3(17.,10.,17.);float sp=8.5+sd.w*2.5;vec3 vel=vec3(.9+wind*2.2,-sp,.35);vec3 p=vec3(sd.x*B.x+time*vel.x,(1.-fract(sd.y+time*sp/B.y))*B.y,sd.z*B.z+time*vel.z);p.xz=mod(p.xz-cameraPosition.xz,B.xz)-B.xz*.5+cameraPosition.xz;L=glow(p);vec3 d=normalize(vel);vec3 s=normalize(cross(d,cameraPosition-p));float ds=length(cameraPosition-p);a=smoothstep(.6,2.,ds);q=position.xy;p+=d*q.y*.20+s*q.x*(.0014+ds*.00045);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, 'varying vec3 L;varying vec2 q;varying float a;void main(){gl_FragColor=vec4(L*(1.-q.x*q.x)*(1.-q.y*q.y)*a*1.25,1.);}')];
    const sp = this.splash = inst(2600, [['sd', 4]]); fill(sp, 'sd', r);
    this.list.push(add(sp, `attribute vec4 sd;${HEAD}varying float t;void main(){float T=time*(2.6+sd.w)+sd.z*17.;float c=floor(T);t=fract(T);vec2 h=h22(vec2(sd.x*91.+c*1.7,sd.y*57.+c*2.3));vec3 p=vec3((h.x-.5)*24.,0.,(h.y-.5)*24.-0.);L=glow(p+vec3(0.,.2,0.));q=position.xy;a=1.-t;float w=.018+.050*sqrt(t),k=.012+.075*sd.w*t*(1.6-t);vec3 rt=normalize(cross(vec3(0.,1.,0.),cameraPosition-p));p+=rt*q.x*w+vec3(0.,1.,0.)*(q.y*.5+.5)*k;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, `varying vec3 L;varying vec2 q;varying float a,t;void main(){float x=abs(q.x),y=q.y*.5+.5;float c=smoothstep(.22,.0,abs(y-x*x*.9))*step(.15,x)+smoothstep(.16,.0,length(vec2(x-.75,y-.85)))+smoothstep(.12,.0,length(vec2(x-.2,y-.7)));gl_FragColor=vec4(L*c*a*.85,1.);}`));
    const dr = this.eaves = inst(1300, [['sd', 4]]); { const a = dr.attributes.sd.array; for (let i = 0; i < 1300; i++) { const s = i % 4; if (s < 2) { a.set([(Math.floor(r() * 100) - 49.5) * .27, 5.0, -10.92, r()], i * 4); } else { const e = s === 2 ? 1 : -1; a.set([e * 12.98, 3.4, 1.5 + (Math.floor(r() * 98) - 48.5) * .25, r()], i * 4); } } }
    this.list.push(add(dr, `attribute vec4 sd;${HEAD}void main(){float t=fract(time*1.05+sd.w)*.98;vec3 p=vec3(sd.x,sd.y-4.9*t*t,sd.z);L=glow(p);q=position.xy;a=step(0.,p.y);vec3 rt=normalize(cross(vec3(0.,1.,0.),cameraPosition-p));p+=rt*q.x*.0065+vec3(0.,1.,0.)*q.y*(.012+t*.11);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, 'varying vec3 L;varying vec2 q;varying float a;void main(){gl_FragColor=vec4(L*(1.-q.x*q.x)*(1.-q.y*q.y)*a*1.1,1.);}'));
    const lf = inst(46, [['sd', 4]]); fill(lf, 'sd', r);
    this.leaves = add(lf, `attribute vec4 sd;${HEAD}void main(){float T=time*(.10+.05*sd.w)+sd.z;float c=floor(T),t=fract(T);vec2 h=h22(vec2(sd.x*91.+c,sd.y*57.+c*2.));vec3 p=vec3(-8.5+h.x*13.+t*3.,5.4*(1.-t),9.-h.y*14.);p.x+=sin(time*1.3+sd.x*30.)*.5;p.z+=cos(time*1.1+sd.y*30.)*.5;L=glow(p);q=position.xy;float b=time*2.+sd.x*20.,g=time*1.4+sd.y*20.;vec3 X=vec3(cos(b),sin(b)*sin(g),sin(b)*cos(g)),Y=vec3(0.,cos(g),-sin(g));a=1.;p+=(X*q.x+Y*q.y)*.062;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, 'uniform sampler2D tL;varying vec3 L;varying vec2 q;varying float a;void main(){if(texture2D(tL,q*.5+.5).g<.5)discard;gl_FragColor=vec4(vec3(.75,.07,.02)*L*1.6,1.);}', { tL: { value: leafTex } }, THREE.NormalBlending); this.leaves.material.depthWrite = true;
  }
  /** Which of the weather there is: rain, splashes, dripping eaves, maple leaves */
  mode(rain, eaves) { this.on = [rain, rain, eaves]; this.leaves.visible = eaves; this.show(true); }
  quality(k) { this.streaks.instanceCount = 9000 * k | 0; const m = Math.min(1, k * 1.4); this.splash.instanceCount = 2600 * m | 0; this.eaves.instanceCount = 1300 * m | 0; }
  show(v) { this.list.forEach((m, i) => m.visible = v && (!this.on || this.on[i])); }
}

/** Soft dark patches under feet and hips: the contact shade of the lighter settings, and their only shadow on the lowest */
export class Blobs {
  constructor(scene) {
    this.g = inst(16, [['s', 4]]); this.g.attributes.s.setUsage(THREE.DynamicDrawUsage); this.k = 1; this.v = new THREE.Vector3();
    this.m = new THREE.Mesh(this.g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: 'attribute vec4 s;varying vec2 q;varying float a;void main(){q=position.xy;a=s.w;gl_Position=projectionMatrix*viewMatrix*vec4(s.x+q.x*s.z,.014,s.y-q.y*s.z,1.);}', fragmentShader: 'varying vec2 q;varying float a;void main(){float r=1.-min(1.,dot(q,q));gl_FragColor=vec4(0.,0.,0.,a*r*r);}' })); this.m.frustumCulled = false; this.m.renderOrder = 1; this.m.visible = false; scene.add(this.m);
  }
  /** bones: hips, chest and both feet of each fighter, wherever they were last drawn */
  update(fighters) {
    const a = this.g.attributes.s.array; let n = 0; for (const f of fighters) { if (!f.body.group.visible) continue; const r = f.rig; for (const [i, w, d, up] of SPOTS) { const p = this.v.copy(r.r[i]).applyMatrix4(r.bones[i].matrixWorld), h = Math.max(0, p.y - up); a[n * 4] = p.x; a[n * 4 + 1] = p.z; a[n * 4 + 2] = (w + h * .30) * (r.scale || 1); a[n * 4 + 3] = Math.min(.92, d * this.k / (1 + h * (i > 4 ? 5 : 1.1))); n++; } }
    this.g.instanceCount = n; this.g.attributes.s.needsUpdate = true;
  }
}
const SPOTS = [[0, .52, .50, .2], [2, .42, .30, .2], [19, .21, .62, .09], [24, .21, .62, .09]]; // bone, size, darkness, height when standing

const TN = 22, TK = 8;
/** Streaks of water thrown off a moving fist or foot: eight ribbons, four for each fighter */
export class Trails {
  constructor(scene) {
    this.t = Array.from({ length: TK }, () => ({ p: Array.from({ length: TN }, () => new THREE.Vector3()), a: new Float32Array(TN), n: 0, col: [1, 1, 1] })); const n = TK * TN * 2, g = this.g = new THREE.BufferGeometry(), I = [];
    for (let k = 0; k < TK; k++) for (let i = 0; i < TN - 1; i++) { const a = (k * TN + i) * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } g.setIndex(I); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('c', new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const e = new Float32Array(n); for (let i = 0; i < n; i++) e[i] = i % 2 * 2 - 1; g.setAttribute('e', new THREE.BufferAttribute(e, 1));
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'attribute vec4 c;attribute float e;varying vec4 vc;varying float ve;void main(){vc=c;ve=e;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec4 vc;varying float ve;void main(){float k=1.-ve*ve;gl_FragColor=vec4(vc.rgb*(.25+k),vc.a*k*k*.7);}' })); this.m.frustumCulled = false; this.m.renderOrder = 6; scene.add(this.m);
  }
  clear() { for (const t of this.t) t.n = 0; }
  /** Give trail k its next point, or null to let it fade */
  push(k, p, strength, col) { const t = this.t[k]; if (!p) return; if (t.n && t.p[0].distanceToSquared(p) > 1.2) t.n = 0; const l = t.p.pop(); l.copy(p); t.p.unshift(l); t.a.copyWithin(1, 0); t.a[0] = strength; t.n = Math.min(TN, t.n + 1); t.col = col; }
  update(dt, cam) {
    const P = this.g.attributes.position.array, C = this.g.attributes.c.array, d = new THREE.Vector3(), s = new THREE.Vector3(), q = new THREE.Vector3(), f = Math.exp(-dt * 9);
    this.t.forEach((t, k) => { for (let i = 0; i < TN; i++) { t.a[i] *= f; const o = (k * TN + i) * 2, j = Math.min(i, Math.max(0, t.n - 1)), p = t.p[j], a = i < t.n ? t.a[i] * (1 - i / TN) : 0; d.subVectors(t.p[Math.max(0, j - 1)], t.p[Math.min(j + 1, Math.max(0, t.n - 1))]); s.crossVectors(d, q.subVectors(cam.position, p)); if (s.lengthSq() < 1e-9) s.set(0, 1e-4, 0); s.setLength(.042 * (1 - i / TN * .75)); for (const e of [0, 1]) { const z = e ? 1 : -1; P[(o + e) * 3] = p.x + s.x * z; P[(o + e) * 3 + 1] = p.y + s.y * z; P[(o + e) * 3 + 2] = p.z + s.z * z; C.set([...t.col, a], (o + e) * 4); } } });
    this.g.attributes.position.needsUpdate = this.g.attributes.c.needsUpdate = true;
  }
}
/** Broad swept light behind a blade: strips between where the edge began and ended a moment ago */
const SN = 44;
export class Sweeps {
  constructor(scene) {
    this.t = Array.from({ length: 4 }, () => ({ b: Array.from({ length: SN }, () => new THREE.Vector3()), t: Array.from({ length: SN }, () => new THREE.Vector3()), a: new Float32Array(SN), n: 0, col: [1, 1, 1] })); const n = 4 * SN * 2, g = this.g = new THREE.BufferGeometry(), I = [], e = new Float32Array(n * 2);
    for (let k = 0; k < 4; k++) for (let i = 0; i < SN; i++) { const a = (k * SN + i) * 2; if (i < SN - 1) I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); e.set([0, i / SN, 1, i / SN], a * 2); }
    g.setIndex(I); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('c', new THREE.BufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('e', new THREE.BufferAttribute(e, 2));
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'attribute vec4 c;attribute vec2 e;varying vec4 vc;varying vec2 ve;void main(){vc=c;ve=e;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec4 vc;varying vec2 ve;void main(){float edge=pow(ve.x,3.)+.9*smoothstep(.90,1.,ve.x);gl_FragColor=vec4(vc.rgb*(.14+edge),vc.a*(.12+edge)*smoothstep(0.,.10,ve.x));}' })); this.m.frustumCulled = false; this.m.renderOrder = 6; scene.add(this.m);
    this.lb = new THREE.Vector3(); this.lt = new THREE.Vector3(); this.d0 = new THREE.Vector3(); this.d1 = new THREE.Vector3();
  }
  clear() { for (const t of this.t) t.n = 0; }
  stop(k) { this.t[k].cut = true; }
  add(s, b, t, a) { const x = s.b.pop(), y = s.t.pop(); x.copy(b); y.copy(t); s.b.unshift(x); s.t.unshift(y); s.a.copyWithin(1, 0); s.a[0] = a; s.n = Math.min(SN, s.n + 1); }
  push(k, b, t, strength, col) {
    const s = this.t[k]; s.col = col; if (s.cut || !s.n) { s.n = 0; s.cut = false; s.vb = null; this.add(s, b, t, strength); return; } const vb = b.clone().sub(s.b[0]), m0 = s.vb || vb; s.vb = vb; const pb = this.lb.copy(s.b[0]), pt = this.lt.copy(s.t[0]), l0 = pt.distanceTo(pb), l1 = t.distanceTo(b), u = this.d0.subVectors(pt, pb).normalize().clone(), v = this.d1.subVectors(t, b).normalize().clone(), n = Math.min(6, 1 + Math.floor(pt.distanceTo(t) / .09)), B0 = pb.clone(), x = new THREE.Vector3(), y = new THREE.Vector3(); for (let i = 1; i <= n; i++) { const e = i / n; const e2 = e * e, e3 = e2 * e; x.copy(B0).multiplyScalar(2 * e3 - 3 * e2 + 1).addScaledVector(b, 3 * e2 - 2 * e3).addScaledVector(m0, e3 - 2 * e2 + e).addScaledVector(vb, e3 - e2); y.lerpVectors(u, v, e).normalize().multiplyScalar(l0 + (l1 - l0) * e).add(x); this.add(s, x, y, strength); }
  }
  update(dt) {
    const P = this.g.attributes.position.array, C = this.g.attributes.c.array, f = Math.exp(-dt * 11);
    this.t.forEach((s, k) => { for (let i = 0; i < SN; i++) { s.a[i] *= f; const j = Math.min(i, Math.max(0, s.n - 1)), o = (k * SN + i) * 2, a = i < s.n ? s.a[i] * (1 - i / SN) : 0; s.b[j].toArray(P, o * 3); s.t[j].toArray(P, o * 3 + 3); C.set([...s.col, a], o * 4); C.set([...s.col, a], o * 4 + 4); } });
    this.g.attributes.position.needsUpdate = this.g.attributes.c.needsUpdate = true;
  }
}
/** Rings of water pushed out across the stone by heavy landings */
export class Rings {
  constructor(scene) { const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); this.r = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 1 }, col: { value: new THREE.Vector3(1, 1, 1) } }, vertexShader: 'varying vec2 q;void main(){q=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 q;uniform float t;uniform vec3 col;${NOISE}void main(){float r=length(q),a=atan(q.y,q.x),w=.07+.16*t,n=n2(vec2(a*6.,r*8.-t*6.));float k=exp(-pow((r-.86-.06*n)/w,2.))*(1.-smoothstep(.9,1.,r))*(1.-t)*(1.-t)*(.5+n);gl_FragColor=vec4(col,k);}` })); m.visible = false; m.renderOrder = 3; scene.add(m); return { m, t: 1, d: .5, R: 2 }; }); this.n = 0; }
  add(x, z, R = 2, d = .5, col = [.24, .29, .38]) { const r = this.r[this.n++ % 6]; r.t = 0; r.d = d; r.R = R; r.m.position.set(x, .025, z); r.m.material.uniforms.col.value.set(...col); r.m.visible = true; }
  update(dt) { for (const r of this.r) if (r.m.visible) { r.t += dt / r.d; if (r.t >= 1) { r.m.visible = false; continue; } r.m.scale.setScalar(.2 + r.R * (1 - (1 - r.t) ** 2.4)); r.m.material.uniforms.t.value = r.t; } }
}
