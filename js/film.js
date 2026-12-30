// The film pipeline: contact shade, mist and lantern halos, depth of field, motion blur, bloom, colour grade.
import * as THREE from 'three';
import { U, NOISE, LAMPS } from './shared.js';
const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const COMMON = `varying vec2 vUv;uniform sampler2D tDepth;uniform mat4 iVP;uniform vec3 cam;uniform vec2 res,nf;uniform float frame;
vec3 wp(vec2 uv,float d){vec4 p=iVP*vec4(uv*2.-1.,d*2.-1.,1.);return p.xyz/p.w;} // position relative to the camera
float ld(float d){return nf.x*nf.y/(nf.y-d*(nf.y-nf.x));}float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}`;
const u = v => ({ value: v }), V2 = () => u(new THREE.Vector2()), M = () => u(new THREE.Matrix4());
export class Film {
  constructor(renderer, moon) {
    this.r = renderer; this.moon = moon; this.scene = new THREE.Scene(); this.cam = new THREE.Camera(); this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const S = this.S = { tDepth: u(null), iVP: M(), cam: u(new THREE.Vector3()), res: V2(), nf: V2(), frame: u(0) }, mk = (f, un) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: f, uniforms: un, depthTest: false, depthWrite: false });
    this.ao = mk(COMMON + `uniform float pix;vec3 gp(vec2 q){q=(floor(q*res)+.5)/res;return wp(q,texture2D(tDepth,q).x);} // snap to texel centres, or half-size sampling bands
      void main(){vec2 uv=(floor(vUv*res)+.5)/res;float d=texture2D(tDepth,uv).x;if(d>=1.){gl_FragColor=vec4(1.);return;}vec3 p=wp(uv,d);float dist=length(p);vec2 e=1./res;vec3 r1=gp(uv+vec2(e.x,0))-p,r2=p-gp(uv-vec2(e.x,0)),u1=gp(uv+vec2(0,e.y))-p,u2=p-gp(uv-vec2(0,e.y));vec3 n=normalize(cross(dot(r1,r1)<dot(r2,r2)?r1:r2,dot(u1,u1)<dot(u2,u2)?u1:u2));
      float R=mix(.42,1.1,smoothstep(6.,25.,dist)),rad=min(R*pix/dist,.14),a=ign(gl_FragCoord.xy)*6.283,o=0.;for(int i=0;i<14;i++){float k=(float(i)+.5)/14.,an=a+float(i)*2.4;vec3 v=gp(uv+vec2(cos(an)*res.y/res.x,sin(an))*rad*k)-p;float l=dot(v,v);o+=max(0.,dot(v,n)-.008-dist*.0012)/(l+.008)*smoothstep(R*R*1.6,R*R*.3,l);}gl_FragColor=vec4(clamp(1.-o*.13*R,.1,1.));}`, { ...S, pix: this.pix = u(1) });
    this.vol = mk(COMMON + NOISE + `
#include <packing>
      uniform sampler2D tSh;uniform mat4 shM;uniform vec3 moonDir,moonCol,lampP[${LAMPS}],lampC[${LAMPS}];uniform float time,flash,steps;
      void main(){float d=texture2D(tDepth,vUv).x;vec3 v=wp(vUv,min(d,.9999));float dist=length(v);v/=dist;bool sky=d>=1.;float D=min(dist,60.);float sig=.0125;float tr=sky?1.:exp(-max(D-3.,0.)*sig);
       vec3 L=(vec3(.030,.041,.060)+flash*vec3(.10,.13,.19))*(1.-exp(-D*sig*1.15))*(sky?smoothstep(.45,.0,v.y)*.55:1.);
       for(int i=0;i<${LAMPS};i++){vec3 o=cam-lampP[i];float b=dot(o,v),h=sqrt(max(dot(o,o)-b*b,.012));L+=lampC[i]*.00135*(atan((b+D)/h)-atan(b/h))/h;} // light scattered by mist round each lantern
       float mu=dot(v,moonDir),ph=.05+.22*pow(max(mu,0.),4.),st=min(D,22.)/steps,t=st*ign(gl_FragCoord.xy+frame*5.588),s=0.;
       for(int i=0;i<24;i++){if(float(i)>=steps)break;vec3 q=cam+v*t;vec4 c=shM*vec4(q,1.);c.xyz/=c.w;float l=1.;if(all(greaterThan(c.xy,vec2(0.)))&&all(lessThan(c.xy,vec2(1.))))l=step(c.z-.001,unpackRGBAToDepth(texture2D(tSh,c.xy)));float den=.35+1.2*n3(q*vec3(.35,.7,.35)+vec3(time*.16,0.,time*.07))*(.5+1.6*exp(-max(q.y,0.)*.8));s+=l*den;t+=st;}
       L+=(moonCol*.55+flash*vec3(1.2,1.4,1.8))*ph*s*st*.034;gl_FragColor=vec4(L,tr);}`, { ...S, tSh: this.tSh = u(null), shM: u(moon.shadow.matrix), moonDir: U.moonDir, moonCol: U.moonCol, lampP: U.lampP, lampC: U.lampC, time: U.time, flash: U.flash, steps: this.steps = u(20) });
    this.comp = mk(COMMON + `uniform sampler2D tCol,tAo,tVol;void main(){float d=ld(texture2D(tDepth,vUv).x);vec3 c=texture2D(tCol,vUv).rgb;float a=0.,w=0.;vec4 v=vec4(0.);vec2 e=2./res;for(int y=-2;y<=1;y++)for(int x=-2;x<=1;x++){vec2 q=vUv+(vec2(x,y)+.5)*e;float k=1./(.02+abs(ld(texture2D(tDepth,q).x)-d)/d);a+=texture2D(tAo,q).r*k;v+=texture2D(tVol,q)*k;w+=k;}a/=w;v/=w;float l=dot(c,vec3(.3,.6,.1));a=mix(a,1.,smoothstep(.6,3.,l)*.7);gl_FragColor=vec4(min(c*a*v.a+v.rgb,vec3(40.)),1.);}`, { ...S, tCol: u(null), tAo: u(null), tVol: u(null) });
    this.dof = mk(COMMON + `uniform sampler2D tCol;uniform float focus,amount;float coc(float z){float o=max(abs(z-focus)-1.6,0.);return min(o/z*amount,.0105);}
      void main(){float z=ld(texture2D(tDepth,vUv).x),c0=coc(z);float a=ign(gl_FragCoord.xy)*6.283;vec4 s=vec4(texture2D(tCol,vUv).rgb,1.);float R=.0105;for(int i=1;i<30;i++){float r=sqrt(float(i)/30.)*R,an=a+float(i)*2.39996;vec2 q=vUv+vec2(cos(an)*res.y/res.x,sin(an))*r;float zz=ld(texture2D(tDepth,q).x),c=coc(zz);if(zz>z)c=min(c,c0*2.);float w=smoothstep(r-.0012,r+.0004,c)/max(c*c*9e4,1.)*max(c0*c0*9e4,1.);w=min(w,1.);vec3 t=texture2D(tCol,q).rgb;s+=vec4(t,1.)*w;}gl_FragColor=vec4(s.rgb/s.a,1.);}`, { ...S, tCol: u(null), focus: this.focus = u(4), amount: this.dofK = u(.011) });
    this.tile = mk(`varying vec2 vUv;uniform sampler2D t;uniform vec2 e;void main(){vec2 m=vec2(0.);float b=0.;for(int y=0;y<8;y++)for(int x=0;x<8;x++){vec2 v=texture2D(t,vUv+(vec2(x,y)-3.5)*e).rg;float l=dot(v,v);if(l>b){b=l;m=v;}}gl_FragColor=vec4(m,0.,1.);}`, { t: u(null), e: V2() });
    this.near = mk(`varying vec2 vUv;uniform sampler2D t;uniform vec2 e;void main(){vec2 m=vec2(0.);float b=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 v=texture2D(t,vUv+vec2(x,y)*e).rg;float l=dot(v,v);if(l>b){b=l;m=v;}}gl_FragColor=vec4(m,0.,1.);}`, { t: u(null), e: V2() });
    this.mb = mk(COMMON + `uniform sampler2D tCol,tVel,tNear;uniform mat4 pVP;uniform float k;vec2 vel(vec2 q){vec4 v=texture2D(tVel,q);if(v.a>.5)return v.rg*k;vec4 p=pVP*vec4(wp(q,texture2D(tDepth,q).x),1.);vec2 c=(q-(p.xy/p.w*.5+.5))*k;return c*min(1.,.02/max(length(c),1e-5));}
      void main(){vec2 v0=vel(vUv),vn=texture2D(tNear,vUv).rg*k;vec2 v=dot(vn,vn)>dot(v0,v0)?vn:v0;float m=length(v);v*=min(1.,.07/max(m,1e-5));m=min(m,.07);vec4 s=vec4(texture2D(tCol,vUv).rgb,1.);if(m*res.x<1.){gl_FragColor=s;return;}float j=ign(gl_FragCoord.xy+frame*3.1),l0=length(v0);
      for(int i=0;i<16;i++){float t=(float(i)+j)/16.-.5;vec2 q=vUv-v*t;float r=abs(t)*m,ls=length(vel(q));float w=max(smoothstep(r*.5-.001,r*.5+.001,ls*.5),smoothstep(r*.5-.001,r*.5+.001,l0*.5));s+=vec4(texture2D(tCol,q).rgb,1.)*w;}gl_FragColor=vec4(s.rgb/s.a,1.);}`, { ...S, tCol: u(null), tVel: u(null), tNear: u(null), pVP: M(), k: u(1) });
    this.down = mk(`varying vec2 vUv;uniform sampler2D t;uniform vec2 e;uniform float first;void main(){vec3 c=texture2D(t,vUv).rgb*.25;for(int i=0;i<4;i++){vec2 o=vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.);c+=texture2D(t,vUv+o*e).rgb*.125;c+=texture2D(t,vUv+o*e*2.).rgb*.0625;}if(first>.5)c=min(c,vec3(12.));gl_FragColor=vec4(c,1.);}`, { t: u(null), e: V2(), first: u(0) });
    this.up = mk(`varying vec2 vUv;uniform sampler2D t,b;uniform vec2 e;void main(){vec3 c=vec3(0.);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)c+=texture2D(t,vUv+vec2(x,y)*e).rgb*(x==0?2.:1.)*(y==0?2.:1.)/16.;gl_FragColor=vec4(mix(texture2D(b,vUv).rgb,c,.62),1.);}`, { t: u(null), b: u(null), e: V2() });
    this.fin = mk(`varying vec2 vUv;uniform sampler2D t,tB;uniform float exposure,time,aspect,fade,hurt,drain,punch;uniform vec2 e;${NOISE}
      vec3 aces(vec3 v){v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v;vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.432951)+.238081;return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.);}
      void main(){vec2 c0=vUv-.5;float r2=dot(c0*vec2(aspect,1.),c0*vec2(aspect,1.));vec2 ca=c0*(r2*.004+punch*.012);vec3 c=vec3(texture2D(t,vUv+ca).r,texture2D(t,vUv).g,texture2D(t,vUv-ca).b);vec3 n=(texture2D(t,vUv+vec2(e.x,0)).rgb+texture2D(t,vUv-vec2(e.x,0)).rgb+texture2D(t,vUv+vec2(0,e.y)).rgb+texture2D(t,vUv-vec2(0,e.y)).rgb)*.25;c=max(c+clamp(c-n,-.2,.2)*.4,0.);
       c=mix(c,texture2D(tB,vUv).rgb,.15);c*=exposure*(1.-smoothstep(.12,1.05,r2)*.62);c=aces(c*1.5);float l=dot(c,vec3(.2126,.7152,.0722));vec3 g=c*mix(vec3(.88,.99,1.12),vec3(1.07,1.0,.90),smoothstep(.04,.6,l));g=mix(vec3(l),g,1.08);float red=smoothstep(.05,.25,c.r-max(c.g,c.b)*1.6);c=mix(g,mix(vec3(l)*vec3(.92,.98,1.06),g,red),drain);c=mix(c,c*c*(3.-2.*c),.30);
       float vg=smoothstep(.16,.75,r2+.10*n2(vUv*vec2(aspect,1.)*7.));c=mix(c,vec3(.20,.0,.0)*(.4+l),vg*hurt);
       c=mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));c+=(h12(gl_FragCoord.xy+fract(time)*917.)-.5)*.030;gl_FragColor=vec4(c*fade,1.);}`, { t: u(null), tB: u(null), exposure: this.exposure = u(1), time: U.time, aspect: u(1), e: V2(), fade: this.fadeU = u(1), hurt: this.hurt = u(0), drain: this.drain = u(0), punch: this.punch = u(0) });
    // bodies are drawn once more to record how each point moved on screen
    this.velScene = new THREE.Scene(); this.velScene.matrixWorldAutoUpdate = false; this.actors = [];
  }
  addActor(rig, meshes) {
    const sk = rig.skeleton; sk.computeBoneTexture(); const src = sk.boneTexture.image, prev = new THREE.DataTexture(new Float32Array(src.data.length), src.width, src.height, THREE.RGBAFormat, THREE.FloatType); prev.needsUpdate = true;
    const m = new THREE.ShaderMaterial({ uniforms: { prevT: u(prev), pVP: M(), tDepth: this.S.tDepth, res: V2(), ...{} }, vertexShader: `#include <common>
#include <skinning_pars_vertex>
      uniform highp sampler2D prevT;uniform mat4 pVP;varying vec4 a,b;mat4 pb(float i){int s=textureSize(prevT,0).x,j=int(i)*4,x=j%s,y=j/s;return mat4(texelFetch(prevT,ivec2(x,y),0),texelFetch(prevT,ivec2(x+1,y),0),texelFetch(prevT,ivec2(x+2,y),0),texelFetch(prevT,ivec2(x+3,y),0));}
      void main(){vec3 transformed=position;
#include <skinbase_vertex>
#include <skinning_vertex>
       a=projectionMatrix*viewMatrix*vec4(transformed,1.);vec4 p=vec4(position,1.);vec4 q=(pb(skinIndex.x)*skinWeight.x+pb(skinIndex.y)*skinWeight.y+pb(skinIndex.z)*skinWeight.z+pb(skinIndex.w)*skinWeight.w)*p;b=pVP*vec4(q.xyz,1.);gl_Position=a;}`, fragmentShader: 'varying vec4 a,b;uniform sampler2D tDepth;uniform vec2 res;void main(){if(gl_FragCoord.z>texture2D(tDepth,gl_FragCoord.xy/res).x+.0006)discard;gl_FragColor=vec4((a.xy/a.w-b.xy/b.w)*.5,0.,1.);}' });
    const g = new THREE.Group(); for (const s of meshes) { const k = new THREE.SkinnedMesh(s.geometry, m); k.bind(sk, new THREE.Matrix4()); k.frustumCulled = false; g.add(k); } this.velScene.add(g); const A = { sk, prev, m, g, fresh: true }; this.actors.push(A); return A;
  }
  size(w, h, samples) {
    w |= 0; h |= 0; this.w = w; this.h = h; for (const k of ['main', 'aoT', 'volT', 'a', 'b', 'vel', 'tl', 'nr']) this[k]?.dispose(); this.dn?.forEach(x => x.dispose()); this.upT?.forEach(x => x.dispose()); this.main?.depthTexture?.dispose();
    const T = (w, h, o = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o }), near = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    this.main = T(w, h, { samples, depthBuffer: true }); this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.main.depthTexture.minFilter = this.main.depthTexture.magFilter = THREE.NearestFilter; this.aoT = T(w / 2, h / 2); this.volT = T(w / 2, h / 2); this.a = T(w, h); this.b = T(w, h); this.vel = T(w / 2, h / 2, { depthBuffer: true, ...near }); this.tl = T(w / 32, h / 32, near); this.nr = T(w / 32, h / 32); this.dn = []; this.upT = []; for (let i = 1; i <= 6; i++) { this.dn.push(T(w >> i, h >> i)); this.upT.push(T(w >> i, h >> i)); } this.S.res.value.set(w, h); }
  pass(m, to) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  render(camera, dt, q) {
    const S = this.S, VP = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), toW = new THREE.Matrix4().makeTranslation(camera.position); S.iVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse.clone().setPosition(0, 0, 0)).invert(); S.cam.value.copy(camera.position); S.nf.value.set(camera.near, camera.far); S.tDepth.value = this.main.depthTexture; S.frame.value = (S.frame.value + 1) % 8; this.pix.value = camera.projectionMatrix.elements[5] * .5; this.tSh.value = this.moon.shadow.map?.texture || null;
    this.pass(this.ao, this.aoT); this.pass(this.vol, this.volT); const c = this.comp.uniforms; c.tCol.value = this.main.texture; c.tAo.value = this.aoT.texture; c.tVol.value = this.volT.texture; this.pass(this.comp, this.a); let out = this.a, spare = this.b;
    if (q.dof) { this.dof.uniforms.tCol.value = out.texture; this.pass(this.dof, spare);[out, spare] = [spare, out]; }
    if (q.blur && this.prev && !this.cut) {
      for (const A of this.actors) { A.g.visible = A.on !== false && !A.fresh; A.m.uniforms.pVP.value.copy(this.prev); A.m.uniforms.res.value.set(this.vel.width, this.vel.height); } const col = this.r.getClearAlpha(); this.r.setClearColor(0, 0); this.r.setRenderTarget(this.vel); this.r.clear(); this.r.render(this.velScene, camera); this.r.setClearColor(0, col);
      const t = this.tile.uniforms; t.t.value = this.vel.texture; t.e.value.set(2 / this.vel.width, 2 / this.vel.height); this.pass(this.tile, this.tl); const n = this.near.uniforms; n.t.value = this.tl.texture; n.e.value.set(1 / this.tl.width, 1 / this.tl.height); this.pass(this.near, this.nr);
      const m = this.mb.uniforms; m.tCol.value = out.texture; m.tVel.value = this.vel.texture; m.tNear.value = this.nr.texture; m.pVP.value.copy(this.prev).multiply(toW); m.k.value = Math.min(1.1, 0.0088 / Math.max(dt, .002)); this.pass(this.mb, spare);[out, spare] = [spare, out];
    }
    this.prev = VP; this.cut = false; for (const A of this.actors) { A.prev.image.data.set(A.sk.boneMatrices.subarray(0, A.prev.image.data.length)); A.prev.needsUpdate = true; A.fresh = A.on === false; }
    let s = out; this.dn.forEach((d, i) => { const k = this.down.uniforms; k.t.value = s.texture; k.e.value.set(1 / s.width, 1 / s.height); k.first.value = i ? 0 : 1; this.pass(this.down, d); s = d; }); for (let i = 4; i >= 0; i--) { const k = this.up.uniforms; k.t.value = s.texture; k.b.value = this.dn[i].texture; k.e.value.set(1 / s.width, 1 / s.height); this.pass(this.up, this.upT[i]); s = this.upT[i]; }
    const f = this.fin.uniforms; f.tB.value = s.texture; f.t.value = out.texture; f.e.value.set(1 / this.w, 1 / this.h); f.aspect.value = this.w / this.h; this.pass(this.fin, null); this.r.setRenderTarget(null);
  }
}
