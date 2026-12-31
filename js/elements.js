// Fire, water and lightning: what lives on fists, feet and blades, and what they do to whoever they touch.
// Everything is written once, when it is born, and moved by the graphics card from then on. Four pools, one draw call each, none when nothing burns.
import * as THREE from 'three';
import { U, LAMPS, clamp, lerp, rng } from './shared.js';
import { B } from './rig.js';
import { ARMS } from './styles.js';

export const ELEMENTS = {
  fire: { name: 'Fire', col: [7, 2.1, .38], css: '#ff7a2c' },
  water: { name: 'Water', col: [.45, 1.9, 2.7], css: '#46cfe6' },
  lightning: { name: 'Lightning', col: [2.0, 2.7, 7.5], css: '#93a8ff' },
};
const ID = { fire: 0, water: 1, lightning: 2 }, TAU = Math.PI * 2, R = Math.random;

// ---------------------------------------------------------------- shared noise: two clouds (r, g) and the slope of the first (b, a)
function noiseTex() {
  const N = 128, r = rng(41), out = new Uint8Array(N * N * 4), field = () => {
    const f = new Float32Array(N * N); let lo = 9, hi = -9;
    for (let c = 6, a = 1; c <= 48; c *= 2, a *= .55) { const g = Float32Array.from({ length: c * c }, r), st = N / c; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / st, v = y / st, i = Math.floor(u), j = Math.floor(v); let p = u - i, q = v - j; p = p * p * (3 - 2 * p); q = q * q * (3 - 2 * q); const i1 = (i + 1) % c, j1 = (j + 1) % c; f[y * N + x] += a * lerp(lerp(g[j * c + i], g[j * c + i1], p), lerp(g[j1 * c + i], g[j1 * c + i1], p), q); } }
    for (const v of f) { if (v < lo) lo = v; if (v > hi) hi = v; } return f.map(v => clamp((v - lo) / (hi - lo)));
  }, a = field(), b = field();
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, dx = a[y * N + (x + 1) % N] - a[y * N + (x + N - 1) % N], dy = a[(y + 1) % N * N + x] - a[(y + N - 1) % N * N + x]; out[i * 4] = a[i] * 255; out[i * 4 + 1] = b[i] * 255; out[i * 4 + 2] = clamp(.5 + dx * 3) * 255; out[i * 4 + 3] = clamp(.5 + dy * 3) * 255; }
  const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

const HEAD = 'uniform float clock;uniform sampler2D tN;float hh(float n){return fract(sin(n*12.9898)*43758.5453);}\n';
const LIT = `uniform vec3 lampP[${LAMPS}],lampC[${LAMPS}];uniform float flash;vec3 lampsAt(vec3 p){vec3 s=vec3(.05,.075,.11)+flash*vec3(.5,.6,.8);for(int i=0;i<${LAMPS};i++){vec3 d=lampP[i]-p;s+=lampC[i]*.034/(dot(d,d)+.6);}return s;}\n`;
const GONE = 'gl_Position=vec4(2.,2.,2.,1.);return;';
// heat 0..1 to colour: deep red, orange, yellow, and white-yellow only at the very heart
const FIRE = 'vec3 burn(float t){t=clamp(t,0.,1.);float s=t*t;return vec3(5.4*t,2.35*s*(.35+.65*t)+.12*t,1.35*s*s*t)*(.35+1.25*t);}\n';
// thin, clear water: dark where you look straight through it, bright at the rim, with hard little highlights. Colour is already multiplied by cover.
const WATER = `vec4 clear(vec3 n,vec3 v,vec3 L,float thick){float f=1.-abs(dot(n,v));float fr=f*f*f;vec3 r=reflect(-v,n);float hi=pow(max(dot(r,normalize(vec3(-.45,.75,.45))),0.),40.)+.6*pow(max(dot(r,normalize(vec3(.6,.55,-.3))),0.),24.);
 float sky=smoothstep(-.2,.9,r.y);vec3 c=L*(.10+.55*sky*fr+hi*6.)+vec3(.035,.27,.39)*(.07+1.2*fr)+vec3(.45,.95,1.1)*hi*1.2;return vec4(c*thick,(.10+.42*fr)*thick);}\n`;

/** A fixed ring of things that are written once at birth. attrs: the vec4s that make up one of them */
class Pool {
  constructor(scene, base, max, attrs, order, uniforms, vs, fs) {
    const g = new THREE.InstancedBufferGeometry(); g.index = base.index; for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); let o = 0; this.stride = attrs.length * 4; this.a = new Float32Array(max * this.stride); this.buf = new THREE.InstancedInterleavedBuffer(this.a, this.stride, 1); this.buf.setUsage(THREE.DynamicDrawUsage); for (const k of attrs) { g.setAttribute(k, new THREE.InterleavedBufferAttribute(this.buf, 4, o)); o += 4; }
    this.max = this.end = max; this.next = this.top = 0; this.until = 0; this.lo = 1e9; this.hi = -1; this.range = { start: 0, count: 0 }; g.instanceCount = 1; this.g = g;
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms, vertexShader: vs, fragmentShader: fs })); this.m.frustumCulled = false; this.m.renderOrder = order; this.m.matrixAutoUpdate = false; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 50); this.cold = true; this.m.onAfterRender = () => { this.cold = false; }; scene.add(this.m); // cold: not compiled yet, so it stays visible, empty, until it has been drawn once
  }
  /** Where to write the next one, alive until the given moment */
  take(until) { const i = this.next; this.next = i + 1 < this.end ? i + 1 : 0; if (i >= this.top) this.top = i + 1; if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i; if (until > this.until) this.until = until; return i * this.stride; }
  commit(now) {
    const on = now < this.until; this.m.visible = on || this.cold; if (!on) { this.next = this.top = 0; this.g.instanceCount = 1; this.lo = 1e9; this.hi = -1; return false; } this.g.instanceCount = this.top;
    if (this.hi >= 0) { const s = this.lo * this.stride, e = (this.hi + 1) * this.stride, q = this.buf.updateRanges, r = this.range; if (q.length) { const e0 = r.start + r.count; r.start = Math.min(r.start, s); r.count = Math.max(e0, e) - r.start; } else { r.start = s; r.count = e - s; q.push(r); } this.buf.needsUpdate = true; this.lo = 1e9; this.hi = -1; } return true;
  }
  clear() { this.until = 0; this.next = this.top = 0; this.lo = 1e9; this.hi = -1; this.g.instanceCount = 1; this.m.visible = this.cold; }
}
const quad = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
const grid = (nx, ny, y0) => { const p = [], I = []; for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) p.push(x / nx, y0 + (1 - y0) * y / ny, 0); for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { const a = y * (nx + 1) + x; I.push(a, a + 1, a + nx + 1, a + nx + 1, a + 1, a + nx + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(I); return g; };

// kinds of particle
const FLAME = 0, SMOKE = 1, EMBER = 2, DROP = 3, MIST = 4, SPARK = 5, FLASH = 6, SPLASH = 9; // FLASH + element id
const BITS_V = `attribute vec4 A,V,K;varying vec2 q;flat varying vec4 w;varying vec3 L;varying float asp;${HEAD}${LIT}
void main(){float t=clock-A.w,a=t/V.w,k=K.y;if(t<0.||a>=1.||K.x<=0.){${GONE}}
 float drag=k<.5?3.4:k<1.5?1.8:k<2.5?1.7:k<3.5?.5:k<4.5?3.:k<5.5?2.4:6.,g=k<.5?3.0:k<1.5?1.0:k<2.5?.7:k<3.5?-9.8:k<4.5?-.5:k<5.5?-5.:0.;
 float e=exp(-drag*t),s=K.x;vec3 G=vec3(0.,g,0.),p=A.xyz+V.xyz*(1.-e)/drag+G/drag*(t-(1.-e)/drag),v=V.xyz*e+G*(1.-e)/drag;
 float z=K.z*6.283;if(k<.5||k>1.5&&k<2.5){float m=k<.5?.05:.16;p+=m*t*vec3(sin(t*7.+z*3.),0.,cos(t*8.3+z*5.));}
 bool ball=k>2.5&&k<3.5,spk=k>4.5&&k<5.5;if(p.y<.004&&(ball||spk)){${GONE}} L=k>2.5&&k<4.5||k>8.5||k>.5&&k<1.5?lampsAt(p):vec3(0.);
 vec4 c=viewMatrix*vec4(p,1.);float near=smoothstep(.45,1.3,-c.z);if(k<.5||k>5.5)c.xyz*=1.-min(s*.6,.25)/max(-c.z,.5);
 q=position.xy;asp=1.;vec2 x=vec2(cos(z),sin(z));
 if(k<.5||k>1.5&&k<3.5||spk){vec3 f=(viewMatrix*vec4(k<.5?v+vec3(0.,1.1,0.):v,0.)).xyz;float sp=length(f.xy);vec2 d=sp>.02?f.xy/sp:vec2(0.,1.);asp=k<.5?1.35+min(sp*.22,1.6):ball?1.+min(sp*.45,3.5):1.+min(sp*1.1,9.);x=vec2(d.y,-d.x);
  s*=k<.5?(.55+.75*sqrt(a))*(1.-.35*a):ball?1.:1.-.5*a;c.xy+=(d*q.y*asp+x*q.x)*s*near;}
 else{s*=k<1.5?.6+2.2*a:k<4.5?.5+1.8*a:k>8.5?.25+.95*(1.-(1.-a)*(1.-a)*(1.-a)):.75+.45*a;c.xy+=(x*q.x+vec2(-x.y,x.x)*q.y)*s*near;}
 w=vec4(k,a,K.z,K.w);gl_Position=projectionMatrix*c;}`;
const BITS_F = `varying vec2 q;flat varying vec4 w;varying vec3 L;varying float asp;${HEAD}${FIRE}${WATER}
void main(){float k=w.x,a=w.y,r=length(q);vec2 sd=vec2(w.z*7.13,w.z*3.71);
 if(k<.5){float y=q.y*.5+.5,x=q.x*(1.+.9*y*y);float d=1.-length(vec2(x,q.y*(q.y<0.?1.15:.95)));if(d<=0.)discard;
  vec4 n=texture2D(tN,vec2(q.x*.24,q.y*.17-clock*.60)+sd);float m=texture2D(tN,q*vec2(.52,.27)+n.ba*.16-vec2(0.,clock*.9)+sd.yx).g;float f=d*1.6+(n.r*.70+m*.75-.82)*(1.15+.8*y)-a*a*.85-y*.10;if(f<=0.)discard;
  float h=smoothstep(0.,.95,f)*(1.-.55*a)*w.w;float cut=smoothstep(0.,.10,f);gl_FragColor=vec4(burn(h*1.05)*cut*(1.-a*.6),cut*.55*(1.-a*a));return;}
 if(r>=1.)discard;
 if(k<1.5){float n=texture2D(tN,q*.2+sd+vec2(0.,-clock*.06)).r;float m=smoothstep(.25,1.05,(1.-r)*1.1+n*.6-.1)*smoothstep(0.,.2,a)*(1.-a)*w.w;gl_FragColor=vec4((vec3(.012,.011,.012)+L*.10+vec3(.32,.06,.01)*(1.-a)*(1.-a)*n)*m,m*.42);return;}
 if(k<2.5){float fl=.55+.45*sin(clock*31.+w.z*90.);float m=(1.-r)*(1.-a);gl_FragColor=vec4(mix(vec3(6.,1.1,.12),vec3(10.,5.2,1.5),m)*m*fl*w.w*1.4,0.);return;}
 if(k<3.5){float z=sqrt(1.-r*r);vec4 c=clear(normalize(vec3(q.x,q.y/asp,z)),vec3(0.,0.,1.),L*1.8,1.);c.rgb+=vec3(.10,.50,.70)*pow(r,5.)*.8;c*=smoothstep(1.,.86,r)*min(1.,(1.-a)*5.)*w.w;gl_FragColor=c;return;}
 if(k<4.5){float n=texture2D(tN,q*.22+sd).r,m=(1.-r)*(1.-r)*smoothstep(.15,.9,n+.25*(1.-r))*(1.-a)*w.w;gl_FragColor=vec4((L*.5+vec3(.03,.13,.18))*m,m*.16);return;}
 if(k<5.5){float m=(1.-r)*(1.-a*a);gl_FragColor=vec4(mix(vec3(1.2,1.9,8.),vec3(9.,10.,13.),m*m)*m*w.w,0.);return;}
 if(k<8.5){float g=1.-a,m=(exp(-r*r*5.5)-.004)*g*g*w.w;vec3 c=k<6.5?vec3(3.6,1.15,.22):k<7.5?vec3(.25,1.0,1.45):vec3(1.3,1.8,5.4);gl_FragColor=vec4((c+vec3(3.)*exp(-r*r*38.)*g)*max(m,0.),0.);return;}
 // a splash seen face on: a crown of water torn into fingers
 float an=atan(q.y,q.x)*.15915;vec4 n=texture2D(tN,vec2(an*2.+sd.x,sd.y+r*.10)),n1=texture2D(tN,vec2(an*5.,r*.35-a*.15)+sd.yx);float edge=.42+.55*n.r,in0=edge*(.25+.68*a),d=smoothstep(edge,edge-.09,r)*smoothstep(in0,in0+.14,r+.25*(n1.g-.5));d*=smoothstep(a*1.05-.25,a*1.05+.05,n1.r+.22);if(d<.01)discard;
 float rim=smoothstep(edge-.22,edge-.03,r);vec3 nn=normalize(vec3(q/max(r,1e-3)*(rim*1.6-.5)+(n1.ba-.5)*2.6,.75));vec4 c=clear(nn,vec3(0.,0.,1.),L*1.6,1.);c.rgb+=vec3(.12,.55,.75)*rim*rim*.6;gl_FragColor=c*d*(1.-a*a)*w.w;}`;

// ribbons: each piece joins two moments of a moving point (or of a moving blade), and ages by itself
const RIB_V = `attribute vec4 P0,P1,D0,D1,K;varying vec2 q;flat varying vec4 w;varying float a,sx;varying vec3 L,vN,vV;${HEAD}${LIT}
void main(){float s=position.x*.5+.5;vec3 p=mix(P0.xyz,P1.xyz,s),D=mix(D0.xyz,D1.xyz,s);float t=clock-mix(P0.w,P1.w,s),life=K.w;a=clamp(t/max(life,1e-4),0.,1.);if(clock<P0.w||clock-P1.w>life||K.z<=0.){${GONE}}
 bool sheet=K.x>2.5;float k=sheet?K.x-3.:K.x;sx=mix(D0.w,D1.w,s);q=vec2(sx,sheet?position.y*.5+.5:position.y);float wob=(textureLod(tN,vec2(sx*.35,clock*.3),0.).g-.5);
 vec3 up=vec3(0.,k<.5?.55:k<1.5?-.9*smoothstep(.02,.05,K.y):0.,0.)*t*(k<.5?1.:t*3.),v=cameraPosition-p;
 if(sheet){vN=normalize(cross(P1.xyz-P0.xyz+D0.xyz*.001,D)+vec3(0.,1e-5,0.));p+=D*(q.y+(k<.5?.10*a*q.y:0.));}
 else{vec3 x=cross(D,v);float l=length(x);x=l>1e-5?x/l:vec3(0.,1.,0.);float wd=K.y*(k<.5?(.75+.9*a)*(1.-a*a*.7):k<1.5?(1.-a)*(1.+.5*wob):1.);p+=x*position.y*wd+x*wob*(k<.5?.16*a:k<1.5?.10*a:0.);vN=x;}
 p+=up;vV=normalize(v);L=lampsAt(p);w=vec4(k,sheet?1.:0.,K.z,K.y);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
const RIB_F = `varying vec2 q;flat varying vec4 w;varying float a,sx;varying vec3 L,vN,vV;${HEAD}${FIRE}${WATER}
void main(){bool sheet=w.y>.5;float e=sheet?q.y:q.y*q.y,g=1.-a;
 if(w.x<.5){vec4 n=texture2D(tN,vec2(sx*.55,q.y*.22-clock*.5));float m=texture2D(tN,vec2(sx*1.3-clock*.2,q.y*.42-clock*.8)+n.ba*.10).g;float body=sheet?smoothstep(0.,.75,e)*1.15*smoothstep(1.,.93,e+.10*(n.r-.5)):1.05-e*.95;
  float f=body+(n.r*.6+m*.6-.68)*.95-a*1.15;if(f<=0.)discard;float cut=smoothstep(0.,.12,f),h=smoothstep(0.,1.1,f)*(.55+.45*g);gl_FragColor=vec4(burn(h*(sheet?.80:1.))*cut,cut*(sheet?.10:.22)*g)*w.z*(.3+.7*g);return;}
 if(w.x<1.5){vec4 n=texture2D(tN,vec2(sx*.42,q.y*.20+a*.12)),m=texture2D(tN,vec2(sx*1.1,q.y*.5+.3));vec3 nn;float d;
  if(sheet){d=smoothstep(.12,.7,e+(n.r-.5)*.7)*smoothstep(1.,.97,e);d*=smoothstep(a*1.1-.12,a*1.1+.06,n.r*.6+m.g*.5+.12);nn=normalize(vN+(vec3(n.b,m.b,n.a)-.5)*2.4);}
  else{float y=q.y;d=smoothstep(1.,.86,abs(y)+.35*a*(m.r-.2));d*=smoothstep(a*1.05-.10,a*1.05+.05,n.g*.7+.42-.2*e);nn=normalize(vN*y*1.15+vV*sqrt(max(0.,1.-e*.96))+(vec3(m.b,n.b,m.a)-.5)*1.1);}
  if(d<.01)discard;vec4 c=clear(nn,vV,L*1.6,1.);if(!sheet)c.rgb+=vec3(.10,.50,.68)*e*e*.75;else c.rgb+=vec3(.10,.50,.68)*smoothstep(.82,.98,e)*.8;gl_FragColor=c*d*min(1.,g*2.5)*w.z*(sheet?.8:1.);return;}
 // lightning: three wires that jump about inside the ribbon
 float T=floor(clock*26.),o=0.;for(int i=0;i<3;i++){float fi=float(i);float c=texture2D(tN,vec2(sx*(.9+.5*fi),T*.137+fi*.31)).r-.5+(texture2D(tN,vec2(sx*3.1,T*.21+fi*.47)).g-.5)*.45;float y=sheet?.86-fi*.13+c*.34:c*1.55;float d=abs(q.y-y);o+=(.012/(d*d*(sheet?18.:3.2)+.012)+.10/(d*(sheet?14.:6.)+.25)*.35)*(i==0?1.:.55*step(.35,hh(T+fi*7.)));}
 o*=sheet?smoothstep(.0,.6,e)*smoothstep(1.02,.95,e):1.-e*e;o*=g*g*w.z;gl_FragColor=vec4(mix(vec3(.55,.95,4.2),vec3(8.,9.,12.),clamp(o*o*.7,0.,1.))*o,0.);}`;

// arcs: a jagged path between two points. Forks are arcs that begin part of the way along their parent.
const ARC_V = `attribute vec4 A,E,K;varying float y,x;flat varying float g,fk;${HEAD}
float jag(float t,float s){float o=0.,f=4.,m=1.;for(int i=0;i<4;i++){float p=t*f,c=floor(p);o+=m*(mix(hh(c+s*1.7+f),hh(c+1.+s*1.7+f),p-c)-.5);f*=2.05;m*=.55;}return o;}
vec3 bend(vec3 a,vec3 d,vec3 u,vec3 v,float t,float s,float m){float e=min(1.,4.*t*(1.-t)*1.5);return a+d*t+(u*jag(t,s)+v*jag(t,s+31.))*m*e;}
void main(){float t=clock-A.w;if(t<0.||t>=E.w||K.y<=0.){${GONE}}
 float s=K.x*97.+floor(t*24.)*13.,m=K.z,F=K.w;vec3 a=A.xyz,d=E.xyz-a;float l=length(d);vec3 n=d/max(l,1e-4),u=normalize(cross(n,abs(n.y)>.8?vec3(1.,0.,0.):vec3(0.,1.,0.))),v=cross(n,u);m*=l;float wd=K.y;fk=1.;
 if(F>0.){vec3 b=bend(a,d,u,v,F,s,m);float an=hh(s+F*50.)*6.283;vec3 o=normalize(n*.75+(u*cos(an)+v*sin(an))*.8);d=o*min(l*(.18+.30*hh(s+F*91.)),.5+1.1*hh(s+F*91.));a=b;n=o;u=normalize(cross(n,vec3(.31,.9,.29)));v=cross(n,u);m=length(d)*.28;s+=F*177.;wd*=.6;fk=.55;}
 x=position.x;y=position.y;vec3 p=bend(a,d,u,v,x,s,m),p0=bend(a,d,u,v,max(0.,x-.028),s,m),p1=bend(a,d,u,v,min(1.,x+.028),s,m);vec3 sd=cross(p1-p0,cameraPosition-p);float q=length(sd);sd=q>1e-6?sd/q:u;p.y=max(p.y,.02);p+=normalize(cameraPosition-p)*.09;
 p+=sd*y*(wd*7.+.0016*length(cameraPosition-p));float k=1.-t/E.w;g=(.35+.65*k)*(.55+.45*hh(s*.7+2.))*min(1.,k*3.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
const ARC_F = `varying float y,x;flat varying float g,fk;void main(){float e=abs(y),c=smoothstep(.24,.08,e),h=max(0.,1.-e);float t=fk<.9?1.-x:1.;gl_FragColor=vec4((vec3(9.,10.,13.)*c+vec3(.55,1.35,5.6)*(h*h*h*.75+.05*h))*g*fk*t,0.);}`;

// shells: rings, pillars and waves are tubes; pools and scorch marks are discs
const WALL = 0, PILLAR = 1, WAVE = 2, GEYSER = 3, SCORCH = 4, PUDDLE = 5, CRAWL = 6;
const SHELL_V = `attribute vec4 A,S,K;varying vec2 q;flat varying vec4 w;flat varying float RR;varying vec3 L,vN,vP;${HEAD}${LIT}
float k,a,Rr,H,up;vec2 form(float v){if(k<.5){float o=1.-pow(1.-a,2.4);return vec2(Rr*(.12+.88*o)+v*v*H*.32,v*H*up*(1.-.35*a));}if(k<1.5)return vec2(Rr*(1.05-.55*v+.35*v*v+.25*a)*(.5+.5*min(1.,a*6.)),v*H*min(1.,a*5.));
 if(k<2.5){float o=1.-pow(1.-a,1.9),h=H*up*sin(3.1416*pow(a,.55));return vec2(Rr*(.10+.90*o)+h*(.75*v*v-.35*(1.-v)),h*sin(v*2.0));}
 if(k<3.5){float h=H*sin(3.1416*pow(a,.62));return vec2(Rr*(.42+.20*(1.-v)*(1.-v)+(.15+.9*a)*v*v*v),h*up*v);}return vec2(Rr*v,.028);}
void main(){float t=clock-A.w;a=t/max(S.x,1e-4);k=S.w;if(t<0.||a>=1.||S.y<=0.){${GONE}}Rr=S.y;H=S.z;float u=position.x,v=position.y,n=textureLod(tN,vec2(u*2.+K.x,K.x*3.+clock*(k<1.5?.25:.06)),0.).r,n1=textureLod(tN,vec2(u*4.+K.x*2.,K.x+.37),0.).g;
 up=k<.5?smoothstep(0.,.10,a)*(.55+.8*n):.55+.55*n+.35*n1*v;vec2 f=form(v),f1=form(v+.04);float an=u*6.28318+(k>.5&&k<1.5?v*1.4+clock*2.:0.);vec3 r=vec3(cos(an),0.,sin(an));if(k>.5&&k<1.5)f.x*=.8+.5*n;
 vec2 d=normalize(f1-f+vec2(1e-5));vN=normalize(r*d.y-vec3(0.,d.x,0.));vec3 p=A.xyz+r*f.x+vec3(0.,f.y,0.);if(k>3.5)vN=vec3(0.,1.,0.);q=k>3.5?vec2(cos(an),sin(an))*v:vec2(u,v);w=vec4(k,a,K.x,K.y);RR=Rr;vP=p;L=lampsAt(p+vec3(0.,.2,0.));gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
const SHELL_F = `varying vec2 q;flat varying vec4 w;flat varying float RR;varying vec3 L,vN,vP;${HEAD}${FIRE}${WATER}
void main(){float k=w.x,a=w.y,g=1.-a;vec3 V=normalize(cameraPosition-vP);
 if(k<1.5){float tl=k<.5?max(2.,floor(RR*2.4)):2.;vec4 n=texture2D(tN,vec2(q.x*tl+w.z,q.y*.30-clock*.62));float m=texture2D(tN,vec2(q.x*tl*2.+w.z,q.y*.62-clock*1.05)+n.ba*.12).g;float face=smoothstep(.02,.55,abs(dot(normalize(vN),V)));
  float f=(1.10-q.y*1.25)*(k<.5?1.:.92)+(n.r*.80+m*.80-.80)*1.15-a*a*1.15;f=f*(.35+.65*face)-(1.-face)*.12;if(f<=0.)discard;float cut=smoothstep(0.,.14,f)*smoothstep(0.,.16,q.y-.10*n.g+.03);gl_FragColor=vec4(burn(smoothstep(0.,1.25,f)*(1.-.45*a)),.34*g)*cut*w.w*min(1.,g*3.);return;}
 if(k<3.5){float tl=max(2.,floor(RR*1.6+1.));bool gy=k>2.5;vec4 n=texture2D(tN,vec2(q.x*tl+w.z,q.y*(gy?.55:.22)-clock*(gy?1.1:.35))),m=texture2D(tN,vec2(q.x*tl*3.,q.y*(gy?1.1:.6)-clock*(gy?1.7:.6)));
  vec3 N=normalize(vN);if(dot(N,V)<0.)N=-N;N=normalize(N+(vec3(n.b,m.b*.8+n.a*.2,n.a)-.5)*1.7);float top=1.-smoothstep(.62,1.,q.y+.55*(m.r-.45)+.4*a*n.r);float d=top*smoothstep(a*1.15-.35,a*1.15-.12,n.r*.6+m.g*.4);if(d<.01)discard;
  vec4 c=clear(N,V,L*1.5,1.);float foam=smoothstep(.45,.95,q.y+.5*(m.g-.4))*smoothstep(.35,.75,m.r);c+=vec4((L*.55+vec3(.10,.34,.44))*foam,.35*foam);c.rgb+=vec3(.015,.10,.15)*(.35+.65*(1.-q.y))*n.r*n.r*2.;gl_FragColor=c*d*min(1.,g*3.)*w.w;return;}
 float r=length(q);if(r>=1.)discard;
 if(k<4.5){vec4 n=texture2D(tN,q*RR*.32+w.z);float m=texture2D(tN,q*RR*.8+n.ba*.15+vec2(clock*.05,-clock*.04)).g;float veins=smoothstep(.16,.0,abs(m-.5))*smoothstep(.30,.75,n.r);float edge=1.-smoothstep(.45,.98,r+.35*(n.r-.5));float h=(veins*.75+.30*n.r*n.r)*edge*min(1.,g*2.);gl_FragColor=vec4(burn(h*.75)*.55+vec3(.5,.10,.012)*edge*g*.22,edge*.45*min(1.,g*2.))*w.w;return;}
 if(k<5.5){vec4 n=texture2D(tN,q*RR*.35+vec2(clock*.05,w.z)),m=texture2D(tN,q*RR*.9-vec2(clock*.07,w.z));float edge=.80+.20*n.r,d=smoothstep(edge,edge-.06,r);float ph=(r*RR*9.-clock*7.)+n.r*2.;float rp=cos(ph)*smoothstep(1.,.2,r)*(.25+.75*g);vec2 dr=r>1e-3?q/r:vec2(0.);vec3 N=normalize(vec3((n.b-.5)*.9+(m.b-.5)*.7+dr.x*rp*.45,1.,(n.a-.5)*.9+(m.a-.5)*.7+dr.y*rp*.45));
  vec4 c=clear(N,V,L*1.5,1.);float rim=smoothstep(edge-.13,edge-.02,r);c.rgb+=vec3(.04,.26,.36)*(rim*.6+max(0.,rp)*.12);c*=.55+.45*max(rim,abs(rp));gl_FragColor=c*d*min(1.,g*2.5)*min(1.,a*14.)*w.w;return;}
 float T=floor(clock*20.),o=0.;vec2 p=q*RR;for(int i=0;i<2;i++){float fi=float(i);vec4 b=texture2D(tN,p*(.16+.13*fi)+vec2(T*.171+fi*.4,T*.093));float n=texture2D(tN,p*.75+b.ba*.1+T*.37).g;float d=abs(b.r+(n-.5)*.20-.5);o+=(.0011/(d*d+.0011)+.05/(d*9.+.09)*.22)*(1.-.4*fi);}
 float front=smoothstep(min(1.,a*5.)+.02,min(1.,a*5.)-.25,r);o*=front*(1.-smoothstep(.55,1.,r))*g*(.55+.45*hh(T));gl_FragColor=vec4(mix(vec3(.45,.80,3.6),vec3(7.,8.,11.),clamp(o*o*.6,0.,1.))*o*w.w,0.);}`;

// parts of the body a burning, soaked or crackling fighter shows it on, and how thick each is
const BODY = [[B.pelvis, B.chest, .13], [B.chest, B.head, .11], [B.pelvis, B.chest, .13]]; for (const s of [0, 1]) BODY.push([B.ua + s * 5, B.el + s * 5, .055], [B.fa + s * 5, B.ha + s * 5, .045]); for (const s of [0, 1]) BODY.push([B.th + s * 5, B.kn + s * 5, .08], [B.sn + s * 5, B.ft + s * 5, .06]);
const SLOTS = 24; // 0-7 limbs, 8-11 blades, 12-15 water coiling on the fists, 16-19 the awakening, 20-23 a second coil
const PATCHES = 10;

export class Elements {
  constructor(scene) {
    this.now = { value: 1 }; this.q = 1; this.frame = 1; const un = { clock: this.now, tN: { value: noiseTex() }, lampP: U.lampP, lampC: U.lampC, flash: U.flash };
    this.bits = new Pool(scene, quad(), 1000, ['A', 'V', 'K'], 8, un, BITS_V, BITS_F); this.ribs = new Pool(scene, quad(), 720, ['P0', 'P1', 'D0', 'D1', 'K'], 7, un, RIB_V, RIB_F);
    this.arcs = new Pool(scene, grid(30, 1, -1), 110, ['A', 'E', 'K'], 9, un, ARC_V, ARC_F); this.shells = new Pool(scene, grid(56, 9, 0), 24, ['A', 'S', 'K'], 6, un, SHELL_V, SHELL_F); this.pools = [this.shells, this.ribs, this.bits, this.arcs];
    this.au = [0, 1].map(() => ({ on: false, f: null, id: 0, g: 0 })); this.ill = Array.from({ length: 6 }, (_, i) => ({ f: null, id: i % 3, n: 0 })); this.wake = { f: null, id: 0, t: 0 };
    this.sP = new Float32Array(SLOTS * 3); this.sD = new Float32Array(SLOTS * 3); this.sV = new Float32Array(SLOTS * 3); this.sT = new Float32Array(SLOTS); this.sS = new Float32Array(SLOTS); this.sF = new Int32Array(SLOTS).fill(-9);
    this.last = new Float32Array(8 * 3); this.lastF = new Int32Array(8).fill(-9); this.vel = new Float32Array(3); this.pp = new Float32Array(PATCHES * 5); this.np = 0; // patches: x, z, radius, left, element
    this.v0 = new THREE.Vector3(); this.v1 = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.light = { pos: new THREE.Vector3(), col: [1, 1, 1], k: 0 }; this.lk = 0; this.lid = 0; this.warm();
  }
  set detail(v) { this.q = clamp(v, .1, 1); for (const p of this.pools) if (p !== this.shells) p.end = Math.round(p.max * (.35 + .65 * this.q)); }
  get detail() { return this.q; }
  /** Keep every material visible, with nothing in it, until it has been drawn once, which compiles it. New instances start this way, so the first frame drawn while loading is enough. */
  warm() { for (const p of this.pools) p.m.visible = p.cold = true; }

  // ------------------------------------------------ writing one thing into a pool
  many(n) { return Math.floor(n * this.q + R()); }
  bit(kind, x, y, z, vx, vy, vz, size, life, wait = 0, k = 1) { const p = this.bits, t = this.now.value + wait, a = p.a, o = p.take(t + life); a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = t; a[o + 4] = vx; a[o + 5] = vy; a[o + 6] = vz; a[o + 7] = life; a[o + 8] = size; a[o + 9] = kind; a[o + 10] = R(); a[o + 11] = k; }
  /** forks: how many branches it throws off */
  arc(ax, ay, az, bx, by, bz, width, bend, life, wait = 0, forks = 0) { const p = this.arcs, t = this.now.value + wait, s = R(), a = p.a; for (let i = 0; i <= forks; i++) { const o = p.take(t + life); a[o] = ax; a[o + 1] = ay; a[o + 2] = az; a[o + 3] = t; a[o + 4] = bx; a[o + 5] = by; a[o + 6] = bz; a[o + 7] = life; a[o + 8] = s; a[o + 9] = width; a[o + 10] = bend; a[o + 11] = i ? .12 + .76 * (i - R() * .8) / forks : 0; } }
  shell(kind, x, z, r, h, life, wait = 0, k = 1) { const p = this.shells, t = this.now.value + wait, a = p.a, o = p.take(t + life); a[o] = x; a[o + 1] = 0; a[o + 2] = z; a[o + 3] = t; a[o + 4] = life; a[o + 5] = r; a[o + 6] = h; a[o + 7] = kind; a[o + 8] = R(); a[o + 9] = k; }
  /** One straight streak of fire or water from a to b, drawn over the given time */
  streak(id, ax, ay, az, bx, by, bz, width, life, over, n) { const P = this.ribs, a = P.a, t = this.now.value, X = (bx - ax) / n, Y = (by - ay) / n, Z = (bz - az) / n, l = Math.hypot(X, Y, Z), s = R() * 9; for (let i = 0; i < n; i++) { const o = P.take(t + over + life); a[o] = ax + X * i; a[o + 1] = ay + Y * i; a[o + 2] = az + Z * i; a[o + 3] = t + over * i / n; a[o + 4] = ax + X * (i + 1); a[o + 5] = ay + Y * (i + 1); a[o + 6] = az + Z * (i + 1); a[o + 7] = t + over * (i + 1) / n; a[o + 8] = a[o + 12] = X; a[o + 9] = a[o + 13] = Y; a[o + 10] = a[o + 14] = Z; a[o + 11] = s + l * i; a[o + 15] = s + l * (i + 1); a[o + 16] = id; a[o + 17] = width; a[o + 18] = 1; a[o + 19] = life; } }
  /** Lead ribbon s on to p. tip: the other end of the edge when it is a blade. Curves are filled in between frames. */
  ribbon(s, p, tip, id, width, k, life) {
    const { sP, sD, sV } = this, j = s * 3, t = this.now.value, px = sP[j], py = sP[j + 1], pz = sP[j + 2], X = p.x - px, Y = p.y - py, Z = p.z - pz, fresh = this.sF[s] !== this.frame - 1; let d = Math.hypot(X, Y, Z); if (tip) d = Math.max(d, Math.hypot(tip.x - px - sD[j], tip.y - py - sD[j + 1], tip.z - pz - sD[j + 2])); this.sF[s] = this.frame;
    if (fresh || d > 1.6) { sP[j] = p.x; sP[j + 1] = p.y; sP[j + 2] = p.z; if (tip) { sD[j] = tip.x - p.x; sD[j + 1] = tip.y - p.y; sD[j + 2] = tip.z - p.z; } sV[j] = NaN; this.sT[s] = t; if (fresh) this.sS[s] = R() * 9; return; }
    if (d < .006) return; if (sV[j] !== sV[j]) { sV[j] = X; sV[j + 1] = Y; sV[j + 2] = Z; if (!tip) { sD[j] = X; sD[j + 1] = Y; sD[j + 2] = Z; } }
    const n = Math.min(this.q < .4 ? 3 : 5, 1 + Math.floor(d / .10)), ax = sV[j], ay = sV[j + 1], az = sV[j + 2], P = this.ribs, a = P.a, t0 = this.sT[s], S0 = this.sS[s], ex = sD[j], ey = sD[j + 1], ez = sD[j + 2], tx = tip ? tip.x - p.x : 0, ty = tip ? tip.y - p.y : 0, tz = tip ? tip.z - p.z : 0, l0 = Math.hypot(ex, ey, ez), l1 = Math.hypot(tx, ty, tz); let ox = px, oy = py, oz = pz, dx = ex, dy = ey, dz = ez, os = S0;
    for (let i = 1; i <= n; i++) {
      const e = i / n, e2 = e * e, e3 = e2 * e, h1 = 3 * e2 - 2 * e3, h2 = e3 - 2 * e2 + e, h3 = e3 - e2, x = px + X * h1 + ax * h2 + X * h3, y = py + Y * h1 + ay * h2 + Y * h3, z = pz + Z * h1 + az * h2 + Z * h3; let nx = x - ox, ny = y - oy, nz = z - oz; if (tip) { nx = ex + (tx - ex) * e; ny = ey + (ty - ey) * e; nz = ez + (tz - ez) * e; const l = lerp(l0, l1, e) / (Math.hypot(nx, ny, nz) || 1); nx *= l; ny *= l; nz *= l; }
      const ns = S0 + d * e, o = P.take(t + life); a[o] = ox; a[o + 1] = oy; a[o + 2] = oz; a[o + 3] = t0 + (t - t0) * (i - 1) / n; a[o + 4] = x; a[o + 5] = y; a[o + 6] = z; a[o + 7] = t0 + (t - t0) * e; a[o + 8] = dx; a[o + 9] = dy; a[o + 10] = dz; a[o + 11] = os; a[o + 12] = nx; a[o + 13] = ny; a[o + 14] = nz; a[o + 15] = ns; a[o + 16] = tip ? id + 3 : id; a[o + 17] = width; a[o + 18] = k; a[o + 19] = life; ox = x; oy = y; oz = z; dx = nx; dy = ny; dz = nz; os = ns;
    }
    sP[j] = p.x; sP[j + 1] = p.y; sP[j + 2] = p.z; sV[j] = X; sV[j + 1] = Y; sV[j + 2] = Z; sD[j] = dx; sD[j + 1] = dy; sD[j + 2] = dz; this.sT[s] = t; this.sS[s] = os;
  }
  shine(id, x, y, z, k) { if (k < this.lk) return; this.lk = Math.min(1, k); this.lid = id; this.light.pos.set(x, y, z); }

  // ------------------------------------------------ what the game asks for
  aura(k, f, kind, rank) { const a = this.au[k]; if (!kind) return; a.on = true; a.f = f; a.id = ID[kind]; a.g = (clamp(rank, 1, 10) - 1) / 9; }
  afflict(k, f, kind, amount) { const a = this.ill[k * 3 + ID[kind]]; a.f = f; a.n = Math.min(1, amount); }

  hit(kind, p, dir, power = 1, rank = 1) {
    const id = ID[kind], g = (rank - 1) / 9, w = clamp(power, .3, 3), m = Math.sqrt(w) * (.8 + .5 * g), l = Math.hypot(dir.x, dir.y, dir.z) || 1, dx = dir.x / l, dy = dir.y / l, dz = dir.z / l; this.shine(id, p.x, p.y, p.z, .45 + .25 * w); this.bit(FLASH + id, p.x, p.y, p.z, 0, 0, 0, .34 * m, id === 2 ? .12 : .20, 0, .85);
    if (id === 0) {
      for (let i = this.many(13 * m); i > 0; i--) { const s = (1 + 4.5 * R()) * m; this.bit(FLAME, p.x, p.y, p.z, dx * s + (R() - .5) * 3.4 * m, dy * s + (R() - .3) * 2.8 * m, dz * s + (R() - .5) * 3.4 * m, (.06 + .10 * R()) * m, .22 + .28 * R(), 0, 1); }
      for (let i = this.many(20 * m); i > 0; i--) { const s = 2 + 6 * R(); this.bit(EMBER, p.x, p.y, p.z, (dx + (R() - .5) * 1.5) * s, (dy + R() * .9) * s, (dz + (R() - .5) * 1.5) * s, .005 + .006 * R(), .4 + .7 * R()); }
      for (let i = this.many(2.5 * m); i > 0; i--) this.bit(SMOKE, p.x, p.y + .05, p.z, dx + R() - .5, .7 + R(), dz + R() - .5, .10 * m, .7 + .5 * R(), .08, .8);
    } else if (id === 1) {
      this.bit(SPLASH, p.x, p.y, p.z, dx * .8, dy * .8, dz * .8, .46 * m, .34, 0, 1); if (w > .9) this.bit(SPLASH, p.x + dx * .1, p.y, p.z + dz * .1, dx * 2, .3, dz * 2, .30 * m, .42, .03, .9);
      for (let i = this.many(30 * m); i > 0; i--) { const s = 1.2 + 4.6 * R(); this.bit(DROP, p.x, p.y, p.z, (dx * .8 + (R() - .5) * 1.7) * s, (dy + (R() - .25) * 1.5) * s, (dz * .8 + (R() - .5) * 1.7) * s, .006 + .016 * R() * R(), 1.1, 0, 1.2); }
      for (let i = this.many(4 * m); i > 0; i--) this.bit(MIST, p.x, p.y, p.z, dx * 2 + (R() - .5) * 2, R(), dz * 2 + (R() - .5) * 2, .20 * m, .5, 0, 1);
    } else {
      const n = 3 + Math.round(3.5 * m * lerp(.6, 1, this.q)); for (let i = 0; i < n; i++) { const an = R() * TAU, u = R() * 1.6 - .7, c = Math.sqrt(Math.max(0, 1 - u * u)), s = (.25 + .35 * R()) * m; this.arc(p.x, p.y, p.z, p.x + (Math.cos(an) * c + dx * .7) * s, Math.max(.03, p.y + (u + dy * .7) * s), p.z + (Math.sin(an) * c + dz * .7) * s, .0045 + .002 * m, .30, .10 + .12 * R(), i * .012, i % 3 ? 1 : 2); }
      for (let i = this.many(18 * m); i > 0; i--) { const s = 2 + 6 * R(); this.bit(SPARK, p.x, p.y, p.z, (dx * .6 + (R() - .5) * 2) * s, (dy + (R() - .3) * 1.8) * s, (dz * .6 + (R() - .5) * 2) * s, .005 + .004 * R(), .2 + .35 * R()); }
    }
    if (w > 1.5) this.shell(id ? id === 1 ? PUDDLE : CRAWL : SCORCH, p.x, p.z, .5 + .28 * w, 0, id ? .55 : .9, .02, .7);
  }

  patch(kind, x, z, r, t) { const id = ID[kind], i = this.np++ % PATCHES * 5, p = this.pp; p[i] = x; p[i + 1] = z; p[i + 2] = r; p[i + 3] = t; p[i + 4] = id; this.shell(id ? id === 1 ? PUDDLE : CRAWL : SCORCH, x, z, r, 0, t, 0, .95); if (id === 1) for (let n = this.many(14 * r + 4); n > 0; n--) { const a = R() * TAU, s = 1 + R(); this.bit(DROP, x + Math.cos(a) * r * .5, .02, z + Math.sin(a) * r * .5, Math.cos(a) * s, 1 + 1.6 * R(), Math.sin(a) * s, .006 + .008 * R(), 1); } }

  burst(kind, p, r) {
    const id = ID[kind], { x, z } = p; this.shine(id, x, .8, z, 1); this.bit(FLASH + id, x, .7, z, 0, 0, 0, .8 + r * .22, id === 2 ? .16 : .30, 0, .8);
    if (id === 0) {
      this.shell(WALL, x, z, r, .50 + .20 * r, .85, 0, .88); this.shell(PILLAR, x, z, .26 + .10 * r, 1.5 + .45 * r, .70, 0, .8); this.shell(SCORCH, x, z, r * 1.05, 0, 1.7);
      for (let i = this.many(9 + 5 * r); i > 0; i--) { const a = R() * TAU, s = r * (1.2 + 1.8 * R()); this.bit(FLAME, x + Math.cos(a) * .25, .08, z + Math.sin(a) * .25, Math.cos(a) * s, .5 + 1.6 * R(), Math.sin(a) * s, .13 + .14 * R(), .35 + .35 * R(), R() * .10, .86); }
      for (let i = this.many(26 + 12 * r); i > 0; i--) { const a = R() * TAU, s = r * 1.6 * R(); this.bit(EMBER, x + Math.cos(a) * .3, .1 + R(), z + Math.sin(a) * .3, Math.cos(a) * s, 2 + 4.5 * R(), Math.sin(a) * s, .006 + .008 * R(), .8 + 1.0 * R(), R() * .2); }
      for (let i = this.many(6); i > 0; i--) { const a = R() * TAU; this.bit(SMOKE, x + Math.cos(a) * .4, .9 + R(), z + Math.sin(a) * .4, Math.cos(a) * .8, 1.6 + R(), Math.sin(a) * .8, .35, 1.1 + .6 * R(), .25 + .15 * R(), .8); }
    } else if (id === 1) {
      this.shell(WAVE, x, z, r, .40 + .24 * r, .95); this.shell(WAVE, x, z, r * .62, .28 + .16 * r, .85, .13); this.shell(PUDDLE, x, z, r * 1.05, 0, 1.6);
      for (let i = this.many(34 + 14 * r); i > 0; i--) { const a = R() * TAU, s = r * (.7 + 1.1 * R()), q = .3 + .5 * R(); this.bit(DROP, x + Math.cos(a) * r * q, .25 + .3 * R(), z + Math.sin(a) * r * q, Math.cos(a) * s, 1.4 + 2.8 * R(), Math.sin(a) * s, .008 + .018 * R() * R(), 1.4, q * .3, 1.2); }
      for (let i = this.many(8); i > 0; i--) { const a = R() * TAU; this.bit(MIST, x + Math.cos(a) * r * .5, .4, z + Math.sin(a) * r * .5, Math.cos(a) * r, .8 + R(), Math.sin(a) * r, .45, .9, .1 + .15 * R(), .9); }
    } else {
      this.shell(CRAWL, x, z, r * 1.05, 0, .75); const n = Math.round(lerp(5, 9, this.q)), a0 = R() * TAU; for (let i = 0; i < n; i++) { const a = a0 + (i + R() * .6) / n * TAU, m = r * (.65 + .35 * R()), w = R() * .10; this.arc(x, .06, z, x + Math.cos(a) * m, .03, z + Math.sin(a) * m, .008, .16, .22 + .16 * R(), w, 2); if (i % 2) this.arc(x + Math.cos(a) * m * .3, .03, z + Math.sin(a) * m * .3, x + Math.cos(a + .8) * m * .75, .4 + .7 * R(), z + Math.sin(a + .8) * m * .75, .005, .28, .16, .10 + w, 1); }
      for (let i = this.many(20 + 9 * r); i > 0; i--) { const a = R() * TAU, s = r * (1 + 2 * R()); this.bit(SPARK, x + Math.cos(a) * .2, .08, z + Math.sin(a) * .2, Math.cos(a) * s, 1 + 4 * R(), Math.sin(a) * s, .006 + .004 * R(), .3 + .5 * R(), R() * .1); }
    }
  }

  bolt(kind, p) {
    const id = ID[kind], { x, z } = p, y = Math.max(.05, p.y);
    if (id === 0) { // a meteor: an eighth of a second of falling fire, then the blow
      const F = .13, sx = -1.6, sy = 5.2, sz = -.9; this.streak(0, x + sx, y + sy, z + sz, x, y, z, .24, .30, F, 12); this.streak(0, x + sx, y + sy, z + sz, x, y, z, .12, .22, F, 12); for (let i = 0; i < 26; i++) { const e = i / 25, u = 1 - e; this.bit(FLAME, x + sx * u + (R() - .5) * .10, y + sy * u, z + sz * u + (R() - .5) * .10, sx * -.8, -sy * .35, sz * -.8, .13 + .10 * e + .05 * R(), .18 + .20 * R(), e * F, 1); if (i % 2) this.bit(EMBER, x + sx * u, y + sy * u, z + sz * u, (R() - .5) * 2, R(), (R() - .5) * 2, .008, .5 + .5 * R(), e * F); }
      this.shine(id, x, 1, z, 1); this.bit(FLASH, x, y + .1, z, 0, 0, 0, 1.0, .28, F, 1); this.shell(WALL, x, z, 1.3, .8, .7, F); this.shell(PILLAR, x, z, .30, 1.7, .55, F); this.shell(SCORCH, x, z, 1.25, 0, 1.8, F);
      for (let i = this.many(16); i > 0; i--) { const a = R() * TAU, s = 1.5 + 3 * R(); this.bit(FLAME, x, .15, z, Math.cos(a) * s, 1 + 2.4 * R(), Math.sin(a) * s, .14 + .12 * R(), .35 + .3 * R(), F); } for (let i = this.many(44); i > 0; i--) { const a = R() * TAU, s = 1 + 4 * R(); this.bit(EMBER, x, .15, z, Math.cos(a) * s, 2 + 5 * R(), Math.sin(a) * s, .006 + .008 * R(), .7 + .9 * R(), F); } for (let i = this.many(5); i > 0; i--) this.bit(SMOKE, x + R() - .5, .5, z + R() - .5, R() - .5, 1.4 + R(), R() - .5, .32, 1.2, F + .15, .8);
    } else if (id === 1) {
      this.shine(id, x, 1, z, .8); this.shell(GEYSER, x, z, .55, 2.9, .85); this.shell(GEYSER, x, z, .34, 3.3, .75, .04, .9); this.shell(WAVE, x, z, 1.5, .42, .8, .06); this.shell(PUDDLE, x, z, 1.35, 0, 1.7);
      for (let i = this.many(70); i > 0; i--) { const a = R() * TAU, s = .4 + 1.5 * R(); this.bit(DROP, x + Math.cos(a) * .22, .1 + R() * .8, z + Math.sin(a) * .22, Math.cos(a) * s, 3 + 5 * R(), Math.sin(a) * s, .008 + .02 * R() * R(), 1.7, R() * .22, 1.2); } for (let i = this.many(9); i > 0; i--) this.bit(MIST, x, .4 + 1.8 * R(), z, (R() - .5) * 2.4, 1.2, (R() - .5) * 2.4, .42, .9, .08 + .2 * R(), 1);
    } else {
      const sx = x + (R() - .5) * 1.8, sz = z + (R() - .5) * 1.8; this.shine(id, x, 1.4, z, 1); for (let i = 0; i < 3; i++) this.arc(sx, 9, sz, x, y, z, i ? .009 : .016, .13, i ? .13 : .20, i * .085, i ? 3 : 5); this.bit(FLASH + 2, x, y + .15, z, 0, 0, 0, 1.15, .22, 0, 1); this.bit(FLASH + 2, x, y + .15, z, 0, 0, 0, .8, .14, .09, .8);
      this.shell(CRAWL, x, z, 1.5, 0, .7); for (let i = 0; i < 6; i++) { const a = (i + R()) * TAU / 6, m = .5 + .7 * R(); this.arc(x, y, z, x + Math.cos(a) * m, .03, z + Math.sin(a) * m, .006, .22, .2 + .15 * R(), .02 + R() * .12, 1); }
      for (let i = this.many(44); i > 0; i--) { const a = R() * TAU, s = 1 + 4 * R(); this.bit(SPARK, x, y + .05, z, Math.cos(a) * s, 1 + 5 * R(), Math.sin(a) * s, .006 + .005 * R(), .35 + .6 * R()); }
    }
  }

  awaken(kind, f) { const w = this.wake; w.f = f; w.id = ID[kind]; w.t = 0; this.shell(w.id ? w.id === 1 ? PUDDLE : CRAWL : SCORCH, f.pos.x, f.pos.z, 1.15, 0, 2.3); }

  clear() { for (const p of this.pools) p.clear(); this.wake.f = null; for (const a of this.au) a.on = false; for (const a of this.ill) a.n = 0; for (let i = 0; i < PATCHES; i++) this.pp[i * 5 + 3] = 0; this.sF.fill(-9); this.lastF.fill(-9); this.lk = 0; this.now.value = 1; }

  get glow() { if (this.lk < .02) return null; const l = this.light, c = ELEMENTS[this.lid === 0 ? 'fire' : this.lid === 1 ? 'water' : 'lightning'].col, t = this.now.value, m = 1 / Math.max(c[0], c[1], c[2]); l.col[0] = c[0] * m; l.col[1] = c[1] * m; l.col[2] = c[2] * m; l.k = this.lk * (this.lid === 0 ? .82 + .18 * Math.sin(t * 37) * Math.sin(t * 23.7) : this.lid === 1 ? 1 : .55 + .45 * Math.sin(Math.floor(t * 24) * 12.9)); return l; }

  // ------------------------------------------------ every frame
  update(dt) {
    this.frame++; const t = this.now.value += dt; this.lk *= Math.exp(-dt * 7);
    for (let k = 0; k < 2; k++) { const a = this.au[k]; if (a.on) { this.live(k, a, dt); a.on = false; } }
    for (let i = 0; i < 6; i++) { const a = this.ill[i]; if (a.n > .01) { this.suffer(a, dt); a.n = 0; } }
    const p = this.pp; for (let i = 0; i < PATCHES * 5; i += 5) if (p[i + 3] > 0) { p[i + 3] -= dt; this.burnOn(p[i], p[i + 1], p[i + 2], Math.min(1, p[i + 3] * 2), p[i + 4], dt); }
    if (this.wake.f) this.rise(dt);
    let any = false; for (let i = 0; i < 4; i++) any = this.pools[i].commit(t) || any; if (!any && t > 400) { this.now.value = 1; for (const q of this.pools) q.until = 0; this.sF.fill(-9); } // the clock starts again while nobody is looking, to stay exact
  }

  /** The element on the hands, feet or blade of fighter k */
  live(k, a, dt) {
    const f = a.f, id = a.id, g = a.g, tip = f.rig.tip, m = f.state === 'attack' ? f.move : null, on = m && f.t > m.hit[0] - .12 && f.t < m.w[m.w.length - 1].hit[1] + .07, blade = on && m.edge && f.armed; let hot = 0;
    if (on && !blade) if (m.multi) for (let i = 0; i < m.w.length; i++) hot |= 1 << m.w[i].limb; else hot = 1 << f.blow.limb;
    const big = m ? clamp(m.special ? 1.35 : .75 + m.dmg * .018, .75, 1.35) : 1, str = .80 + .2 * g;
    if (f.armed && f.arms?.e) for (let i = 0; i < (ARMS[f.weapon]?.twin ? 2 : 1); i++) { const e = f.arms.e[i]; if (blade) { this.ribbon(8 + k * 2 + i, e.b, e.t, id, 0, str, (id === 0 ? .20 : id === 1 ? .26 : .16) * (1 + .5 * g)); this.shine(id, e.t.x, e.t.y, e.t.z, .30 + .3 * g); } this.edge(e, id, g, blade, dt); }
    for (let l = 0; l < 4; l++) {
      const p = tip[l], h = hot >> l & 1, n = k * 4 + l, j = n * 3, L = this.last, V = this.vel, ok = this.lastF[n] === this.frame - 1 && dt > 1e-4; if (!ok) { L[j] = p.x; L[j + 1] = p.y; L[j + 2] = p.z; } const d = Math.max(dt, 1e-4); V[0] = clamp((p.x - L[j]) / d, -9, 9); V[1] = clamp((p.y - L[j + 1]) / d, -9, 9); V[2] = clamp((p.z - L[j + 2]) / d, -9, 9); this.lastF[n] = this.frame;
      if (h) { this.ribbon(n, p, null, id, (id === 1 ? .060 : .085) * (.8 + .55 * g) * big, str, (id === 0 ? .24 : id === 1 ? .32 : .18) * (1 + .5 * g)); this.shine(id, p.x, p.y, p.z, .30 + .3 * g); }
      const still = l < 2 ? f.armed ? 0 : 1 : g > .2 ? .35 + .3 * g : 0; if (h || still) this.limb(k, l, p, L[j], L[j + 1], L[j + 2], V, id, g, h ? big : 0, still, dt, f); L[j] = p.x; L[j + 1] = p.y; L[j + 2] = p.z;
    }
  }
  limb(k, l, p, lx, ly, lz, V, id, g, hot, still, dt, f) {
    const s = .8 + .6 * g; if (id === 0) {
      for (let i = this.many(dt * (hot ? 130 + 130 * g : still * (24 + 40 * g))); i > 0; i--) { const e = R(), c = hot ? .12 : .35; this.bit(FLAME, lerp(lx, p.x, e) + (R() - .5) * .06, lerp(ly, p.y, e) + (R() - .5) * .05, lerp(lz, p.z, e) + (R() - .5) * .06, V[0] * c + (R() - .5) * .5, V[1] * c + .35 + .5 * R(), V[2] * c + (R() - .5) * .5, (hot ? .075 * hot : .050) * s * (.7 + .6 * R()), .20 + .16 * R() + .06 * g, 0, hot ? 1 : .92); }
      for (let i = this.many(dt * (hot ? 60 + 60 * g : still * (3 + 12 * g))); i > 0; i--) this.bit(EMBER, p.x, p.y, p.z, V[0] * .3 + (R() - .5) * 1.6, V[1] * .3 + .4 + 1.4 * R(), V[2] * .3 + (R() - .5) * 1.6, .004 + .004 * R(), .4 + .7 * R()); if (R() < dt * still * 1.6 * (1 + g)) this.bit(SMOKE, p.x, p.y + .12, p.z, 0, .5, 0, .06, .9, 0, .5);
    } else if (id === 1) {
      if (l < 2 && still && !hot) { const t = this.now.value * (9.5 + l) + l * 3 + k, fa = f.rig.p[B.ha + l * 5], n = g > .45 ? 2 : 1, r = .075 + .025 * g; for (let i = 0; i < n; i++) { const a = t + i * Math.PI, u = .5 + .5 * Math.sin(t * .21 + i * 2.1); this.v0.set(lerp(p.x, fa.x, u) + Math.cos(a) * r, lerp(p.y, fa.y, u) + Math.sin(a * .93) * r * .75, lerp(p.z, fa.z, u) + Math.sin(a) * r); this.ribbon((i ? 20 : 12) + k * 2 + l, this.v0, null, 1, .016 + .010 * g, .95, .40 + .16 * g); } }
      for (let i = this.many(dt * (hot ? 130 + 120 * g : still * (6 + 12 * g))); i > 0; i--) { const e = R(), c = hot ? .35 : .2, o = hot ? 1.6 : .5; this.bit(DROP, lerp(lx, p.x, e) + (R() - .5) * .07, lerp(ly, p.y, e) + (R() - .5) * .07, lerp(lz, p.z, e) + (R() - .5) * .07, V[0] * c + (R() - .5) * o, V[1] * c + (R() - .3) * o, V[2] * c + (R() - .5) * o, .005 + (hot ? .011 : .006) * R() * R() * s, .9, 0, 1.2); }
      if (hot) for (let i = this.many(dt * 16); i > 0; i--) this.bit(MIST, p.x, p.y, p.z, V[0] * .2, V[1] * .2, V[2] * .2, .12 * s, .35, 0, .8);
    } else {
      const n = this.many(dt * (hot ? 30 + 20 * g : still * (9 + 12 * g))), q = l < 2 ? f.rig.p[B.el + l * 5] : f.rig.p[B.kn + (l - 2) * 5]; for (let i = 0; i < n; i++) { const e = .15 + .75 * R(), r = .07 + .07 * g; if (R() < .55) this.arc(p.x + (R() - .5) * .09, p.y + (R() - .5) * .09, p.z + (R() - .5) * .09, lerp(p.x, q.x, e) + (R() - .5) * r, lerp(p.y, q.y, e) + (R() - .5) * r, lerp(p.z, q.z, e) + (R() - .5) * r, .0028 + .0016 * g + (hot ? .0015 : 0), .42, .07 + .09 * R(), 0, g > .4 ? 1 : 0); else { const a = R() * TAU, u = R() - .4; this.arc(p.x, p.y, p.z, p.x + Math.cos(a) * r * 1.7, Math.max(.03, p.y + u * r * 2.4), p.z + Math.sin(a) * r * 1.7, .0026 + .0014 * g, .45, .06 + .07 * R(), 0, hot ? 1 : 0); } }
      for (let i = this.many(dt * (hot ? 70 + 70 * g : still * (3 + 9 * g))); i > 0; i--) this.bit(SPARK, p.x, p.y, p.z, V[0] * .3 + (R() - .5) * 3, V[1] * .3 + (R() - .2) * 2.4, V[2] * .3 + (R() - .5) * 3, .0035 + .003 * R(), .15 + .25 * R()); if (still && R() < dt * 9) this.bit(FLASH + 2, p.x, p.y, p.z, 0, 0, 0, .10 + .07 * g, .08, 0, .14);
    }
  }
  /** Along a drawn weapon: e.b is where the edge starts, e.t its tip */
  edge(e, id, g, hot, dt) {
    const b = e.b, t = e.t, len = Math.min(1.4, b.distanceTo(t)), s = .8 + .6 * g; if (id === 0) {
      for (let i = this.many(dt * len * (hot ? 150 + 130 * g : 90 + 110 * g)); i > 0; i--) { const u = R() ** .8; this.bit(FLAME, lerp(b.x, t.x, u), lerp(b.y, t.y, u), lerp(b.z, t.z, u), (R() - .5) * .4, .3 + .5 * R(), (R() - .5) * .4, (hot ? .062 : .040) * s * (.7 + .6 * R()), .18 + .18 * R(), 0, .95); }
      for (let i = this.many(dt * (hot ? 70 + 50 * g : 4 + 10 * g)); i > 0; i--) { const u = R(); this.bit(EMBER, lerp(b.x, t.x, u), lerp(b.y, t.y, u), lerp(b.z, t.z, u), (R() - .5) * 1.5, .4 + R(), (R() - .5) * 1.5, .004 + .004 * R(), .4 + .6 * R()); }
    } else if (id === 1) { for (let i = this.many(dt * len * (hot ? 150 + 120 * g : 26 + 34 * g)); i > 0; i--) { const u = R(), c = hot ? 1.8 : .3; this.bit(DROP, lerp(b.x, t.x, u), lerp(b.y, t.y, u), lerp(b.z, t.z, u), (R() - .5) * c, (R() - .5) * c, (R() - .5) * c, .005 + .009 * R() * R() * s, .9, 0, 1.2); } if (R() < dt * (6 + 8 * g)) { const u = R(); this.bit(MIST, lerp(b.x, t.x, u), lerp(b.y, t.y, u), lerp(b.z, t.z, u), 0, -.2, 0, .10, .6, 0, .8); } }
    else { for (let i = this.many(dt * (hot ? 28 : 13 + 16 * g)); i > 0; i--) { const u = .8 * R(), v = Math.min(1, u + .2 + .4 * R()); this.arc(lerp(b.x, t.x, u), lerp(b.y, t.y, u), lerp(b.z, t.z, u), lerp(b.x, t.x, v), lerp(b.y, t.y, v), lerp(b.z, t.z, v), .0028 + .0018 * g, .36, .06 + .08 * R(), 0, g > .4 ? 1 : 0); } for (let i = this.many(dt * (hot ? 80 : 4 + 9 * g)); i > 0; i--) { const u = R(); this.bit(SPARK, lerp(b.x, t.x, u), lerp(b.y, t.y, u), lerp(b.z, t.z, u), (R() - .5) * 3, (R() - .2) * 2.4, (R() - .5) * 3, .0035 + .003 * R(), .15 + .25 * R()); } }
  }
  /** A point somewhere on the skin of f */
  skin(f, out) { const b = BODY[R() * BODY.length | 0], P = f.rig.p, u = R(), p = P[b[0]], q = P[b[1]], a = R() * TAU, r = b[2] * 1.2 * (f.scale || 1); return out.set(lerp(p.x, q.x, u) + Math.cos(a) * r, lerp(p.y, q.y, u) + (R() - .5) * .05, lerp(p.z, q.z, u) + Math.sin(a) * r); }
  suffer(s, dt) {
    const f = s.f, n = s.n, p = this.v0, q = this.v1, vx = f.vel.x * .6, vz = f.vel.z * .6; if (s.id === 0) {
      for (let i = this.many(dt * 105 * n); i > 0; i--) { this.skin(f, p); this.bit(FLAME, p.x, p.y, p.z, vx + (R() - .5) * .3, .35 + .5 * R(), vz + (R() - .5) * .3, (.060 + .065 * R()) * (.7 + .4 * n), .28 + .22 * R(), 0, .92); } for (let i = this.many(dt * 26 * n); i > 0; i--) { this.skin(f, p); this.bit(EMBER, p.x, p.y, p.z, R() - .5, .7 + 1.3 * R(), R() - .5, .004 + .005 * R(), .6 + .7 * R()); } if (R() < dt * 6 * n) { this.skin(f, p); this.bit(SMOKE, p.x, p.y + .2, p.z, 0, .8, 0, .14, 1.1, 0, .7); } this.shine(0, f.pos.x, f.pos.y + (f.y || 0) + 1.1, f.pos.z, .35 * n);
    } else if (s.id === 1) {
      for (let i = this.many(dt * 120 * n); i > 0; i--) { this.skin(f, p); this.bit(DROP, p.x, p.y, p.z, vx + (R() - .5) * .35, -.1 - .5 * R(), vz + (R() - .5) * .35, .007 + .011 * R() * R(), .9, 0, 1.8); } for (let i = this.many(dt * 9 * n); i > 0; i--) { this.skin(f, p); this.bit(MIST, p.x, p.y, p.z, vx, -.35, vz, .15 + .1 * R(), .9, 0, 1.1); } if (R() < dt * 16 * n) { this.skin(f, p); this.streak(1, p.x, p.y, p.z, p.x + vx * .2 + (R() - .5) * .05, Math.max(.02, p.y - .16 - .2 * R()), p.z + vz * .2 + (R() - .5) * .05, .011 + .009 * R(), .34, .16, 4); } if (R() < dt * 13 * n) { this.skin(f, p); this.bit(SPLASH, p.x, p.y, p.z, vx, -.6, vz, .12 + .06 * R(), .34, 0, 1); }
    } else {
      for (let i = this.many(dt * 42 * n); i > 0; i--) { this.skin(f, p); let d = 9; for (let j = 0; j < 4 && d > .55; j++) { this.skin(f, q); d = p.distanceTo(q); } if (d < .75) this.arc(p.x, p.y, p.z, q.x, q.y, q.z, .0034 + .0016 * n, .34, .07 + .10 * R(), 0, R() < .5 ? 1 : 0); } if (R() < dt * 6 * n) { this.skin(f, p); this.arc(p.x, p.y, p.z, p.x + (R() - .5) * .9, .03, p.z + (R() - .5) * .9, .004, .2, .10, 0, 1); }
      for (let i = this.many(dt * 34 * n); i > 0; i--) { this.skin(f, p); this.bit(SPARK, p.x, p.y, p.z, (R() - .5) * 3, 2.2 * R(), (R() - .5) * 3, .0035 + .003 * R(), .2 + .3 * R()); } this.shine(2, f.pos.x, f.pos.y + (f.y || 0) + 1.1, f.pos.z, .35 * n);
    }
  }
  burnOn(x, z, r, k, id, dt) {
    const a = R() * TAU, c = Math.cos(a), s = Math.sin(a), u = r * .85; if (id === 0) { for (let i = this.many(dt * k * (45 + 110 * r * r)); i > 0; i--) { const b = R() * TAU, q = Math.sqrt(R()) * u; this.bit(FLAME, x + Math.cos(b) * q, .05, z + Math.sin(b) * q, (R() - .5) * .3, .5 + .6 * R(), (R() - .5) * .3, .07 + .08 * R(), .35 + .3 * R(), 0, .88); } if (R() < dt * 16 * k) this.bit(EMBER, x + c * u * R(), .1, z + s * u * R(), (R() - .5) * .6, 1 + 1.6 * R(), (R() - .5) * .6, .005 + .004 * R(), .9); this.shine(0, x, .5, z, .25 * k); }
    else if (id === 1) { if (R() < dt * 20 * k) { const q = u * Math.sqrt(R()); this.bit(DROP, x + c * q, .02, z + s * q, c * .3, 1 + R(), s * .3, .006 + .004 * R(), .5); } }
    else { if (R() < dt * 16 * k) { const q = u * R(), b = a + 1.2 * R(); this.arc(x + c * q, .03, z + s * q, x + Math.cos(b) * u, .03 + (R() < .3 ? .25 : 0), z + Math.sin(b) * u, .004, .30, .08 + .1 * R(), 0, 1); } if (R() < dt * 22 * k) this.bit(SPARK, x + c * u * R(), .04, z + s * u * R(), (R() - .5) * 2, 1.6 * R(), (R() - .5) * 2, .004, .25); }
  }
  /** Awakening: three strands climb round the body, close in above the head and break */
  rise(dt) {
    const w = this.wake, f = w.f, id = w.id, T = w.t += dt, e = Math.min(1, T / 1.65), x = f.pos.x, z = f.pos.z, y = f.y || 0, p = this.v2, r = (.82 - .30 * e) * (1 - 2.2 * Math.max(0, e - .8)); this.shine(id, x, y + 1.1 * e + .3, z, .35 + .5 * e);
    if (T < 1.65) for (let i = 0; i < 3; i++) {
      const a = T * (4.2 + 2.2 * e) + i * TAU / 3; p.set(x + Math.cos(a) * r, y + .06 + 2.15 * e * (.55 + .45 * e), z + Math.sin(a) * r); this.ribbon(16 + i, p, null, id, id === 0 ? .15 : id === 1 ? .075 : .13, 1, id === 0 ? .50 : id === 1 ? .75 : .34);
      if (id === 0) for (let j = this.many(dt * 60); j > 0; j--) { this.bit(FLAME, p.x, p.y, p.z, (R() - .5) * .6, .5 * R(), (R() - .5) * .6, .09 + .07 * R(), .3 + .3 * R()); this.bit(EMBER, p.x, p.y, p.z, (R() - .5) * 2, 1 + 2 * R(), (R() - .5) * 2, .006 + .005 * R(), .7 + .6 * R()); }
      else if (id === 1) { for (let j = this.many(dt * 70); j > 0; j--) this.bit(DROP, p.x, p.y, p.z, -Math.sin(a) * 1.5 + R() - .5, .6 * R(), Math.cos(a) * 1.5 + R() - .5, .006 + .012 * R() * R(), 1.2, 0, 1.2); }
      else { if (R() < dt * 26) { const v = this.skin(f, this.v1); this.arc(p.x, p.y, p.z, v.x, v.y, v.z, .0045, .28, .10, 0, 1); } if (R() < dt * 60) this.bit(SPARK, p.x, p.y, p.z, (R() - .5) * 3, 2 * R(), (R() - .5) * 3, .005, .4); }
    }
    else { w.f = null; p.set(x, id === 2 ? y + 1.5 : 0, z); if (id === 2) this.bolt('lightning', p); this.burst(id === 2 ? 'lightning' : id ? 'water' : 'fire', p, 2); }
  }
}
