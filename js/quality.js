// How much to draw, and the watchman who keeps the game running at full speed on whatever it is played on.
import * as THREE from 'three';
import { U } from './shared.js';

/* px: share of the window's pixels each way. max: most screen pixels per CSS pixel. lite: which shaders (0 full, 1 lighter noise and lights,
 * 2 low, 3 lowest). mesh: how coarse the fighters are. post 0: one combined film pass. planar: the floor mirrors the whole scene, otherwise it
 * mirrors a picture of the level taken once. sh, lamp: moon and hall shadow maps (0: none; soft blobs stand in). still: the moon's shadows are drawn once a level.
 * cloth: [steps a second, passes, points between points]. */
export const QUAL = {
  high: { lite: 0, px: 1, max: 1.75, mesh: 1, detail: 1, sh: 2048, lamp: 2048, planar: .6, post: 1, msaa: 4, rain: 1, steps: 24, dof: true, blur: true, tex: 1, cloth: [120, 6, 2], cube: 0, area: 9, min: .6 },
  medium: { lite: 1, px: .85, max: 1.25, mesh: 1.5, detail: 1, sh: 1024, lamp: 1024, planar: .4, post: 1, msaa: 4, rain: .7, steps: 8, dof: true, blur: true, tex: 1, cloth: [120, 5, 2], cube: 0, area: 2.4, min: .6 },
  low: { lite: 2, px: .8, max: 1, mesh: 2, detail: .5, sh: 512, lamp: 1024, still: true, planar: 0, post: 0, msaa: 0, rain: .4, steps: 0, dof: false, blur: false, tex: .5, cloth: [60, 5, 2], cube: 128, bloom: 4, area: 1.05, smooth: 1, min: .6 },
  potato: { lite: 3, px: .62, max: 1, mesh: 2.7, detail: 0, sh: 0, lamp: 0, planar: 0, post: 0, msaa: 0, rain: .22, steps: 0, dof: false, blur: false, tex: .25, cloth: [60, 3, 1], cube: 64, bloom: 3, area: .56, smooth: 0, min: .62 },
};
export const ORDER = ['potato', 'low', 'medium', 'high'];

// ---------- lighter versions of three's own shader parts, switched on by LITE ----------
const C = THREE.ShaderChunk, swap = (k, a, b) => { if (!C[k].includes(a)) return console.warn('quality: three changed', k); C[k] = C[k].replace(a, () => b); };
C.lights_physical_pars_fragment += `
#ifdef LITE
float liteSpec(vec3 l,vec3 n,vec3 v,float r){vec3 h=normalize(l+v);float a=max(r*r,.004),a2=a*a,nh=saturate(dot(n,h)),lh=saturate(dot(l,h)),d=nh*nh*(a2-1.)+1.00001;return min(a2/(12.566*d*d*max(.1,lh*lh)*(a+.5)),60.);}
void RE_Direct_Lite(const in IncidentLight directLight,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in PhysicalMaterial material,inout ReflectedLight reflectedLight){
 float dotNL=saturate(dot(geometryNormal,directLight.direction));vec3 irradiance=dotNL*directLight.color;
 #ifdef USE_CLEARCOAT
 clearcoatSpecularDirect+=irradiance*.05*liteSpec(directLight.direction,geometryNormal,geometryViewDir,material.clearcoatRoughness);
 #endif
 reflectedLight.directSpecular+=irradiance*material.specularColor*liteSpec(directLight.direction,geometryNormal,geometryViewDir,material.roughness);
 reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );}
void RE_IndirectSpecular_Lite(const in vec3 radiance,const in vec3 irradiance,const in vec3 clearcoatRadiance,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in PhysicalMaterial material,inout ReflectedLight reflectedLight){
 #ifdef USE_CLEARCOAT
 clearcoatSpecularIndirect+=clearcoatRadiance*EnvironmentBRDF(geometryClearcoatNormal,geometryViewDir,material.clearcoatF0,material.clearcoatF90,material.clearcoatRoughness);
 #endif
 reflectedLight.indirectSpecular+=radiance*EnvironmentBRDF(geometryNormal,geometryViewDir,material.specularColor,material.specularF90,material.roughness);
 reflectedLight.indirectDiffuse+=material.diffuseColor*irradiance*RECIPROCAL_PI;}
#undef RE_Direct
#define RE_Direct RE_Direct_Lite
#undef RE_IndirectSpecular
#define RE_IndirectSpecular RE_IndirectSpecular_Lite
#endif`;
swap('shadowmap_pars_fragment', '#if defined( SHADOWMAP_TYPE_PCF )', `#ifdef LITE
 vec2 lq=shadowCoord.xy*shadowMapSize-.5,lf=fract(lq),le=1./shadowMapSize,lb=(floor(lq)+.5)*le;
 shadow=mix(mix(texture2DCompare(shadowMap,lb,shadowCoord.z),texture2DCompare(shadowMap,lb+vec2(le.x,0.),shadowCoord.z),lf.x),mix(texture2DCompare(shadowMap,lb+vec2(0.,le.y),shadowCoord.z),texture2DCompare(shadowMap,lb+le,shadowCoord.z),lf.x),lf.y);
#elif defined( SHADOWMAP_TYPE_PCF )`);
// the light of the sky and the hall, as six colours instead of a picture (measured from the real one)
swap('envmap_physical_pars_fragment', '#ifdef USE_ENVMAP', `#ifdef USE_ENVMAP
#if defined(LITE) && (LITE>1)
 vec3 liteSky(vec3 d){vec3 s=d*d;return (s.x*vec3(.057,.065,.087)+s.y*(d.y>0.?vec3(.087,.105,.154):vec3(.031,.025,.020))+s.z*(d.z>0.?vec3(.053,.065,.090):vec3(.149,.099,.091)))*envMapIntensity;}
#endif`);
C.envmap_physical_pars_fragment = C.envmap_physical_pars_fragment.replaceAll('#ifdef ENVMAP_TYPE_CUBE_UV\n\t\t\tvec3 worldNormal', '#if defined(LITE) && (LITE>1)\n\t\t\treturn PI*liteSky(inverseTransformDirection(normal,viewMatrix));\n\t\t#elif defined(ENVMAP_TYPE_CUBE_UV)\n\t\t\tvec3 worldNormal').replaceAll('#ifdef ENVMAP_TYPE_CUBE_UV\n\t\t\tvec3 reflectVec', '#if defined(LITE) && (LITE>1)\n\t\t\treturn liteSky(inverseTransformDirection(reflect(-viewDir,normal),viewMatrix));\n\t\t#elif defined(ENVMAP_TYPE_CUBE_UV)\n\t\t\tvec3 reflectVec');

/** Give every material under these roots the shaders of this setting. Cheap when nothing changed. */
export function dress(roots, lite) {
  const one = m => {
    const was = m.defines?.LITE || 0; if (was === lite) return; if (m.isShaderMaterial) { if (!/LITE|tNoise/.test(m.fragmentShader + m.vertexShader)) return; m.uniforms.tNoise = U.tNoise; }
    else if (!m.userData.noise && (m.userData.noise = true) && Object.hasOwn(m, 'onBeforeCompile')) { const f = m.onBeforeCompile, own = Object.hasOwn(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null, key = own ? null : f.toString(); m.customProgramCacheKey = own || (() => key); m.onBeforeCompile = (s, r) => { f(s, r); s.uniforms.tNoise = U.tNoise; }; }
    if (lite) (m.defines ||= {}).LITE = lite; else delete m.defines.LITE; m.needsUpdate = true;
  };
  for (const r of roots) r.traverse(o => { if (o.material) Array.isArray(o.material) ? o.material.forEach(one) : one(o.material); });
}

// ---------- choosing ----------
/** A first guess, from the name of the graphics chip and a short race: how long a fixed piece of shading takes */
export function guess(renderer) {
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)), phone = matchMedia('(pointer:coarse)').matches, cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
  if (/swiftshader|llvmpipe|basic render|software/i.test(name)) return { tier: 'potato', ms: 99, name };
  const rt = new THREE.WebGLRenderTarget(512, 512, { depthBuffer: false }), cam = new THREE.Camera(), s = new THREE.Scene(), px = new Uint8Array(4), m = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { k: { value: 0 } }, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 v;uniform float k;void main(){vec3 p=vec3(v,k);for(int i=0;i<90;i++)p=abs(sin(p.yzx*1.7+p*p.zxy+.31))+.01*p;gl_FragColor=vec4(fract(p*3.),1.);}' }), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; s.add(q);
  const run = n => { const t = performance.now(); renderer.setRenderTarget(rt); for (let i = 0; i < n; i++) { m.uniforms.k.value += .1; renderer.render(s, cam); } renderer.readRenderTargetPixels(rt, 0, 0, 1, 1, px); return (performance.now() - t) / n; };
  run(1); let ms = 1e9; const t0 = performance.now(); for (let i = 0; i < 6 && performance.now() - t0 < 120; i++) ms = Math.min(ms, run(ms < 2 ? 6 : 1)); renderer.setRenderTarget(null); rt.dispose(); m.dispose(); q.geometry.dispose();
  let tier = ms < GAUGE[0] ? 'high' : ms < GAUGE[1] ? 'medium' : ms < GAUGE[2] ? 'low' : 'potato'; const cap = t => { if (ORDER.indexOf(tier) > ORDER.indexOf(t)) tier = t; };
  if (/intel/i.test(name) && !/arc|iris/i.test(name) || phone) cap('low'); if (cores <= 2 || mem <= 2) cap('low'); else if (cores <= 4 || mem <= 4) cap('medium'); return { tier, ms, name };
}
const GAUGE = [.35, 1.1, 8];

/** Watches real frame times. It lowers sharpness at once when frames run late, asks for a lighter setting when that is not enough,
 *  and tries to climb back only after a long good spell, remembering what failed so that it never swings to and fro. */
export class Watch {
  constructor(tier, scale = 1) { this.set(tier, scale); this.cap = 3; this.capScale = {}; this.wait = 8000; }
  set(tier, scale = 1) { this.i = ORDER.indexOf(tier); this.scale = scale; this.want = this.i; this.clear(700); this.good = 0; this.dud = 0; this.tried = null; }
  get tier() { return ORDER[this.i]; } get min() { return QUAL[this.tier].min; }
  clear(skip = 350) { this.f = []; this.sum = 0; this.busy = 0; this.skip = skip; }
  /** One frame: its length and the part the processor spent, in ms. Returns 'scale' when the sharpness should change now. */
  frame(ms, cpu, gpu = 0) {
    if (ms > 400 || this.held && ms > 25) return null; this.held = false; if (this.skip > 0) { this.skip -= ms; return null; } this.f.push(ms); this.sum += ms; this.busy += cpu; if (this.f.length < 24 || this.sum < 700) return null;
    const f = this.f.sort((a, b) => a - b), mid = f[f.length >> 1], late = f[f.length * .85 | 0], cost = this.busy / f.length, span = this.sum; this.clear(0); this.mid = mid; this.cost = cost;
    if (mid > 19.6) { // too slow
      this.good = 0; const t = this.tried; if (t && t.up) { this.tried = null; this.wait = Math.min(240000, this.wait * 3); if (t.tier !== undefined) { this.cap = this.i - 1; this.want = this.i - 1; return null; } this.capScale[this.i] = t.from; this.scale = t.from; this.clear(); return 'scale'; }
      if (t && !t.up && mid > t.ms * .94) this.dud++; this.tried = null;
      if (mid > 31 && mid < 35.5 && late < 37 && cost < 12 && (gpu ? gpu < 9 : this.dud > 1)) { this.held = true; this.scale = 1; this.want = this.i; return 'scale'; } // the browser itself is holding us at 30 to save power
      const heavy = cost > mid * .8; if (this.scale > this.min + .01 && !heavy && this.dud < 2) { this.tried = { ms: mid, from: this.scale }; this.scale = Math.max(this.min, this.scale * Math.min(.9, Math.max(.7, Math.sqrt(15.5 / mid)))); this.clear(); return 'scale'; }
      if (this.i > 0) { this.late = (this.late || 0) + 1; if (this.late > 1) { this.want = this.i - 1; this.cap = Math.min(this.cap, this.i - 1); if (mid > 30) this.want = Math.max(0, this.i - (mid > 60 ? 2 : 1)); } } return null;
    }
    this.late = 0; if (this.tried && !this.tried.up) this.tried = null; if (this.want < this.i && mid < 17.8 && late < 21) this.want = this.i;
    if (late < 19 || mid < 12) { this.good += span; if (this.tried?.up && this.good > 6000) { this.tried = null; } } else this.good = Math.max(0, this.good - span * 2);
    const room = cost < 9 && (!gpu || gpu < 10.5); if (this.good < this.wait || !room) return null; const top = this.capScale[this.i] ?? 1;
    if (this.scale < top - .01) { this.good = 0; this.tried = { up: true, from: this.scale, ms: mid }; this.scale = Math.min(top, this.scale * 1.12); this.clear(); return 'scale'; }
    if (top === 1 && this.i < this.cap && this.good > this.wait * 3 && (gpu ? gpu < 5 : true) && cost < 6) { this.good = 0; this.want = this.i + 1; } return null;
  }
  /** Between fights: go to the setting it asked for. Returns true when it changed. */
  step() { if (this.want === this.i) return false; const up = this.want > this.i, from = this.i; this.i = this.want; this.scale = 1; this.dud = this.late = 0; this.good = 0; this.tried = up ? { up: true, tier: from, ms: 16 } : null; this.clear(1200); return true; }
}

/** How long the graphics chip itself needs for a frame, where the browser will say */
export class Clock {
  constructor(gl) { this.gl = gl; this.x = gl.getExtension('EXT_disjoint_timer_query_webgl2'); this.ms = 0; this.n = 0; this.q = null; }
  start() { const { gl, x } = this; if (!x) return; if (this.q) { if (this.open || !gl.getQueryParameter(this.q, gl.QUERY_RESULT_AVAILABLE)) return; const ms = gl.getQueryParameter(this.q, gl.QUERY_RESULT) / 1e6; if (!gl.getParameter(x.GPU_DISJOINT_EXT) && ms > 0) this.ms = this.ms ? this.ms + (ms - this.ms) * .2 : ms; gl.deleteQuery(this.q); this.q = null; } if (this.n++ % 5) return; this.q = gl.createQuery(); gl.beginQuery(x.TIME_ELAPSED_EXT, this.q); this.open = true; }
  end() { if (this.open) { this.gl.endQuery(this.x.TIME_ELAPSED_EXT); this.open = false; } }
}
