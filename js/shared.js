// Values every module shares: live uniforms, maths helpers and the GLSL noise.
import * as THREE from 'three';

export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, rate, dt) => lerp(b, a, Math.exp(-rate * dt));
export function rng(seed) { let s = seed >>> 0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

const P = new Uint8Array(512); { const r = rng(7), a = [...Array(256).keys()]; for (let i = 255; i > 0; i--) { const j = r() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) P[i] = a[i & 255]; }
const fade = t => t * t * (3 - 2 * t);
/** Value noise, 0..1 */
export function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = fade(x - i), v = fade(y - j), w = fade(z - k), a = i & 255, b = j & 255, c = k & 255;
  const h = (p, q, r) => P[P[P[a + p & 255] + b + q & 255] + c + r & 255] / 255;
  return lerp(lerp(lerp(h(0, 0, 0), h(1, 0, 0), u), lerp(h(0, 1, 0), h(1, 1, 0), u), v), lerp(lerp(h(0, 0, 1), h(1, 0, 1), u), lerp(h(0, 1, 1), h(1, 1, 1), u), v), w);
}

export const LAMPS = 8; // 0-4 are the masters' lanterns, 5-6 hang from the hall eaves, 7 is the glow from the hall doors
const v = x => ({ value: x });
export const MOON = new THREE.Vector3(-.52, .62, .46).normalize();
export const U = {
  tNoise: v(null), time: v(0), wind: v(0), tint: v(new THREE.Vector3(1, 1, 1)), flash: v(0), moonDir: v(MOON), moonCol: v(new THREE.Color(.42, .60, 1.0)),
  lampP: v(Array.from({ length: LAMPS }, () => new THREE.Vector3())), lampC: v(Array.from({ length: LAMPS }, () => new THREE.Vector3())),
};

/* LITE (see quality.js) is set on the lighter settings: 1 medium, 2 low, 3 lowest. There the same noises are read from a small picture (made in textures.js) in place of being worked out. */
export const NOISE = /* glsl */`
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
#ifdef LITE
uniform sampler2D tNoise;
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return textureLod(tNoise,(i+f+.5)*.00390625,0.).r;}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec2 r=textureLod(tNoise,(i.xy+vec2(37.,17.)*i.z+f.xy+.5)*.00390625,0.).rg;return mix(r.x,r.y,f.z);}
float fb2(vec2 p){float s=.533*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p;s+=.267*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p;return s+.169*n2(p);}
#else
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y);}
float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb2(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n2(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
#endif
`;
