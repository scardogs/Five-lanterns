// Every surface is generated on the GPU at load: colour + height first, then normal, roughness and cavity shade from it.
import * as THREE from 'three';
import { U, rng } from './shared.js';
const TILE = /* glsl */`
precision highp float;varying vec2 vUv;uniform int kind;uniform float px;uniform sampler2D src;
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float tn(vec2 p,vec2 per){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(h1(mod(i,per)),h1(mod(i+vec2(1,0),per)),f.x),mix(h1(mod(i+vec2(0,1),per)),h1(mod(i+vec2(1,1),per)),f.x),f.y);}
float tf(vec2 uv,vec2 per,int o){float a=.5,s=0.,w=0.;for(int i=0;i<8;i++){if(i>=o)break;s+=a*tn(uv*per+float(i)*per*3.,per);w+=a;per*=2.;a*=.52;}return s/w;}
float tr(vec2 uv,vec2 per,int o){float a=.5,s=0.,w=0.;for(int i=0;i<8;i++){if(i>=o)break;float n=1.-abs(tn(uv*per,per)*2.-1.);s+=a*n*n;w+=a;per*=2.;a*=.5;}return s/w;}
`;
const ALBEDO = TILE + /* glsl */`
void main(){vec2 u=vUv;vec3 c;float h;
 if(kind==0){ // courtyard paving, 4 m across: five rows of worn slabs
  vec2 w=u+(vec2(tf(u,vec2(24.),4),tf(u+.4,vec2(24.),4))-.5)*.006;float row=floor(w.y*5.),fy=fract(w.y*5.);float n=mod(row,2.)<.5?4.:3.;float x=w.x*n+h1(vec2(row,3.))*2.;float id=mod(floor(x),n),fx=fract(x);
  vec2 k=vec2(id,row)+1.7;float e=min(min(fx,1.-fx)*4./n,min(fy,1.-fy)*.8);float big=tf(u+h1(k),vec2(6.),6),fine=tf(u,vec2(70.),5),pit=smoothstep(.70,.86,tn(u*180.,vec2(180.)));
  float chip=smoothstep(.55,.8,tf(u+.13,vec2(26.),3))*smoothstep(.09,.0,e);float slab=smoothstep(.004,.030,e-chip*.03);float crack=h1(k+9.)>.62?smoothstep(.985,.999,1.-abs(tf(u+h1(k)*3.,vec2(5.),6)*2.-1.)):0.;
  h=mix(.12,.52+.12*(h1(k+4.)-.5)+(fx-.5)*.14*(h1(k+5.)-.5)+(fy-.5)*.14*(h1(k+6.)-.5)+big*.20+fine*.09-pit*.05-.08*smoothstep(.10,.0,e),slab)-crack*.18;
  vec3 st=mix(vec3(.115,.120,.125),vec3(.205,.195,.175),h1(k+7.));c=st*(.55+.55*big+.35*fine)*(1.-pit*.3);c=mix(c,c*vec3(.62,.64,.60),smoothstep(.5,.72,tf(u+.6,vec2(4.),5)));
  float moss=(1.-smoothstep(.0,.055,e))*smoothstep(.38,.62,tf(u+.27,vec2(5.),4));c=mix(c,vec3(.026,.024,.020),1.-slab);c=mix(c,vec3(.045,.062,.018)*(.6+fine),moss*.8);h+=moss*.05;c*=1.-crack*.7;
 }else if(kind==1){ // timber
  float w=tf(u,vec2(7.,2.),4);float g=tr(u+vec2(w*.03,0.),vec2(46.,2.),5),f=tf(u,vec2(120.,6.),3);h=.55+g*.25+f*.15;float ck=smoothstep(.93,.99,tr(u+.3,vec2(13.,1.),3));h-=ck*.4;c=vec3(.80,.72,.64)*(.55+.45*g+.25*f)*(1.-ck*.7);c*=.8+.4*w;
 }else if(kind==2){ // carved stone, plaster, clay
  float a=tf(u,vec2(5.),7),f=tf(u,vec2(64.),4),p=smoothstep(.62,.8,tn(u*90.,vec2(90.)));h=.4+a*.38+f*.18-p*.12;float run=tf(u,vec2(30.,2.),4);c=vec3(.80,.79,.76)*(.52+.42*a+.3*f)*(1.-p*.25);c*=mix(1.,.62,smoothstep(.45,.75,run)*smoothstep(.35,.6,a));c=mix(c,vec3(.24,.27,.17),smoothstep(.60,.76,tf(u+.4,vec2(6.),5))*.5);
 }else{ // bark
  float w=tf(u,vec2(6.,3.),4);float a=tr(u+vec2(w*.12,0.),vec2(9.,2.),6),b=tf(u,vec2(40.,12.),4);h=a*.75+b*.25;c=mix(vec3(.10,.08,.07),vec3(.62,.50,.42),h*h*1.3);c=mix(c,vec3(.28,.34,.18),smoothstep(.56,.75,w)*.6);
 }
 gl_FragColor=vec4(c,clamp(h,0.,1.));}`;
const NORMAL = TILE + /* glsl */`
void main(){float e=1./px,dx=0.,dy=0.;for(int i=1;i<=2;i++){float o=e*float(i);dx+=(texture2D(src,vUv-vec2(o,0)).a-texture2D(src,vUv+vec2(o,0)).a)/float(i);dy+=(texture2D(src,vUv-vec2(0,o)).a-texture2D(src,vUv+vec2(0,o)).a)/float(i);}
 float h=texture2D(src,vUv).a,k=kind==0?9.:kind==1?5.:kind==2?6.:12.;vec3 n=normalize(vec3(dx*k,dy*k,1.));float low=textureLod(src,vUv,5.).a;float cav=clamp(1.+(h-low)*2.,.22,1.);
 float r=kind==0?mix(.95,.55,h):kind==1?.62:kind==2?.88:.95;gl_FragColor=vec4(n.xy*.5+.5,r,cav);}`;
/** 256 x 256 random numbers. Read with smooth steps it is the same value noise the shaders otherwise work out (see NOISE in shared.js). */
function noisePicture() { const n = 256, r = rng(77), a = new Uint8Array(n * n), d = new Uint8Array(n * n * 4); for (let i = 0; i < a.length; i++) a[i] = r() * 256; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = (y * n + x) * 4; d[o] = a[y * n + x]; d[o + 1] = a[(y + 17 & 255) * n + (x + 37 & 255)]; d[o + 2] = d[o]; d[o + 3] = 255; } const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }
/** size: 1 full, less for lighter settings */
export function bakeTextures(renderer, size = 1) {
  U.tNoise.value ||= noisePicture();
  const cam = new THREE.Camera(), scene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
  const mk = f => new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: f, uniforms: { kind: { value: 0 }, px: { value: 1024 }, src: { value: null } }, depthTest: false, depthWrite: false });
  const ma = mk(ALBEDO), mn = mk(NORMAL), out = {};
  [['slab', 2048], ['wood', 1024], ['stone', 1024], ['bark', 512]].forEach(([name, S], kind) => { const s = Math.max(256, S * size);
    const rt = type => new THREE.WebGLRenderTarget(s, s, { type, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: Math.min(renderer.capabilities.getMaxAnisotropy(), size < 1 ? 3 : 8) }), A = rt(THREE.HalfFloatType), N = rt(THREE.UnsignedByteType);
    ma.uniforms.kind.value = mn.uniforms.kind.value = kind; mn.uniforms.px.value = s; mn.uniforms.src.value = A.texture; quad.material = ma; renderer.setRenderTarget(A); renderer.render(scene, cam); quad.material = mn; renderer.setRenderTarget(N); renderer.render(scene, cam); out[name] = { a: A.texture, n: N.texture };
  });
  renderer.setRenderTarget(null); quad.geometry.dispose(); ma.dispose(); mn.dispose(); return out;
}
