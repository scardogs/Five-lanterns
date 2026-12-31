// Surface shaders built on three's physical material: wet stone, lacquer, skin, cloth, hair.
import * as THREE from 'three';
import { NOISE, U } from './shared.js';

const VERT_WORLD = `vec4 wP=vec4(transformed,1.);
#ifdef USE_INSTANCING
 wP=instanceMatrix*wP;
#endif
 vW=(modelMatrix*wP).xyz;`;
/** Blows bend the body. Everything is worked out in the rest pose, before the bones move it, and shared by skin, clothes and shadow:
 *  dents (with a ripple running out from them), a head that squashes, a trunk that bows and limbs that buckle. */
export const DENTS = 18;
export const DENT = `uniform vec4 dentP[${DENTS}],dentD[${DENTS}],dentR[${DENTS}],headB,bodyB,limbB[4];uniform float dentOn;varying float vD;
vec3 disp(vec3 p,out float b){vec3 o=vec3(0.);b=0.;if(dentOn<.5)return o;
 for(int i=0;i<${DENTS};i++){float a=dentD[i].w,rp=dentR[i].x;if(abs(a)+abs(rp)<1e-4)continue;vec3 q=p-dentP[i].xyz,d=dentD[i].xyz;float r=dentP[i].w,l2=dot(q,q),s=l2/(r*r);if(s>12.)continue;float w=exp(-s*1.5);
  o+=d*a*w+(q-d*dot(q,d))/r*a*w*.55;float l=sqrt(l2);o+=d*rp*sin(l*62.-dentR[i].y*46.)*exp(-l*7.)*smoothstep(0.,.03,l);b+=w*abs(a)/r;}
 o*=1./(1.+length(o)*1.6);float ax=abs(p.x);
 float t=smoothstep(1.525,1.60,p.y)*step(ax,.4);vec3 q=p-vec3(0.,1.668,0.);float h=dot(q,headB.xyz);o+=t*headB.w*(headB.xyz*(.05-h)+(q-headB.xyz*h)*.42);
 float y=p.y,u=clamp((y-.96)/.52,0.,1.);o+=bodyB.xyz*pow(max(sin(3.14159*u),0.),1.5)*smoothstep(.24,.12,ax);
 if(y<.95&&ax<.24)o+=mix(limbB[3].xyz,limbB[2].xyz,smoothstep(-.02,.02,p.x))*sin(3.14159*clamp((y-.04)/.91,0.,1.));
 float s1=(ax-.135)*.7071+(1.43-y)*.7071;o+=(p.x>0.?limbB[0].xyz:limbB[1].xyz)*sin(3.14159*clamp(s1/.56,0.,1.))*smoothstep(.17,.24,ax)*step(.85,y);
 return o;}
vec3 dent(vec3 p,inout vec3 n){float b,c;vec3 o=disp(p,b);vD=b;if(dentOn<.5)return o;
#if defined(LITE)&&(LITE>1)
 return o;
#else
 vec3 t=normalize(abs(n.y)<.9?cross(n,vec3(0.,1.,0.)):cross(n,vec3(1.,0.,0.))),u=cross(n,t);const float e=.007;
 vec3 m=cross(t*e+disp(p+t*e,c)-o,u*e+disp(p+u*e,c)-o);float l=length(m);if(l>1e-9){m/=l;n=normalize(dot(m,n)<0.?n:m+n*.12);}return o;
#endif
}`;
export const dentUniforms = d => ({ dentP: { value: d.p }, dentD: { value: d.d }, dentR: { value: d.r }, headB: { value: d.head }, bodyB: { value: d.body }, limbB: { value: d.limb }, dentOn: d.on });
/** The shadow has to bend with the body, or dents would shade themselves */
export function dentShadow(d) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.customProgramCacheKey = () => 'dentShadow'; m.onBeforeCompile = s => { Object.assign(s.uniforms, dentUniforms(d)); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${DENT}`).replace('#include <begin_vertex>', '#include <begin_vertex>\n{vec3 dn=normal;transformed+=dent(position,dn);}'); }; return m; }
function patch(m, key, { dents = null, vp = '', v = '', fp = '', map = '', col = '', rough = '', metal = '', normal = '', out = '', wrap = null, uniforms = {} }) {
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms); if (dents) { Object.assign(s.uniforms, dentUniforms(dents)); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${DENT}`).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 dentO=dent(position,objectNormal);').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed+=dentO;'); }
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${vp}`).replace('#include <project_vertex>', `#include <project_vertex>\n${v}`);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\n${fp}`).replace('#include <map_fragment>', map).replace('#include <color_fragment>', `#include <color_fragment>\n${col}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`).replace('#include <metalnessmap_fragment>', metal || '#include <metalnessmap_fragment>').replace('#include <normal_fragment_maps>', normal).replace('#include <opaque_fragment>', `${out}\n#include <opaque_fragment>`);
    // Subsurface scattering, approximated: light wraps past the shadow edge, red furthest
    if (wrap) f = f.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replaceAll('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', `{vec3 w=vec3(${wrap});float d=dot(geometryNormal,directLight.direction);vec3 k=clamp((vec3(d)+w)/((1.+w)*(1.+w)),0.,1.);reflectedLight.directDiffuse+=k*directLight.color*BRDF_Lambert(material.diffuseColor);}`));
    s.fragmentShader = f;
  };
  return m;
}
const TRI = /* glsl */`varying vec3 vW;uniform sampler2D tA,tN;uniform float uS,uWet,uBump;${NOISE}
vec3 gA,gN;vec4 gM;
#ifdef LITE
// one face at a time: the axis it looks along most
void tri(vec3 nw){vec3 p=vW*uS,a=abs(nw);vec2 q;vec4 n;if(a.y>=a.x&&a.y>=a.z)q=p.xz;else if(a.x>a.z)q=p.zy;else q=p.xy;gA=texture2D(tA,q).rgb;n=texture2D(tN,q);gM=n;vec2 b=(n.xy*2.-1.)*uBump;gN=normalize(nw+(a.y>=a.x&&a.y>=a.z?vec3(b.x,0.,b.y):a.x>a.z?vec3(0.,b.y,b.x):vec3(b.x,b.y,0.)));}
#else
void tri(vec3 nw){vec3 w=pow(abs(nw),vec3(5.));w/=w.x+w.y+w.z;vec3 p=vW*uS;
 vec4 ax=texture2D(tA,p.zy),ay=texture2D(tA,p.xz),az=texture2D(tA,p.xy);gA=ax.rgb*w.x+ay.rgb*w.y+az.rgb*w.z;
 vec4 nx=texture2D(tN,p.zy),ny=texture2D(tN,p.xz),nz=texture2D(tN,p.xy);gM=nx*w.x+ny*w.y+nz*w.z;
 vec2 a=(nx.xy*2.-1.)*uBump,b=(ny.xy*2.-1.)*uBump,c=(nz.xy*2.-1.)*uBump;gN=normalize(nw+vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c.x,c.y,0.)*w.z);}
#endif`;
/** Static scenery: textures projected along the three world axes, darkened and polished by rain */
export function scenery(tex, { scale = .5, wet = .6, bump = 1, color = 0xffffff, metal = 0, rough = 1, emissive } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, vertexColors: true }); if (emissive) m.emissive.set(emissive);
  return patch(m, 'scenery', { vp: 'varying vec3 vW;', v: VERT_WORLD, fp: TRI, uniforms: { tA: { value: tex.a }, tN: { value: tex.n }, uS: { value: scale }, uWet: { value: wet }, uBump: { value: bump } },
    map: '\n#ifdef LITE\n#ifdef FLAT_SHADED\nvec3 nW0=normalize(cross(dFdx(vW),dFdy(vW)));\n#else\nvec3 nW0=inverseTransformDirection(normalize(vNormal),viewMatrix);\n#endif\n#ifdef DOUBLE_SIDED\nnW0*=gl_FrontFacing?1.:-1.;\n#endif\n#else\nvec3 nW0=normalize(cross(dFdx(vW),dFdy(vW)));\n#endif\ntri(nW0);float up=clamp(gN.y*.7+.35,0.,1.);float wetK=uWet*mix(.45,1.,up)*smoothstep(.25,.6,n2(vW.xz*1.3+vW.y*2.)+.25);diffuseColor.rgb*=gA*gM.a*mix(1.,.55,wetK);',
    rough: 'roughnessFactor*=mix(gM.z,.16+gM.z*.22,wetK);', normal: '\n#ifndef LITE\ntri(inverseTransformDirection(normal,viewMatrix));\n#endif\nnormal=normalize((viewMatrix*vec4(gN,0.)).xyz);' });
}
export const RIPPLE = /* glsl */`
vec2 ripples(vec2 p,float t){vec2 n=vec2(0.);
#if defined(LITE)&&(LITE>1)
#define RINGS 1
#else
#define RINGS 3
#endif
 for(int k=0;k<RINGS;k++){float s=1.7+float(k)*1.1;vec2 q=p*s+float(k)*7.3,i=floor(q);
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=i+vec2(x,y);float r=h12(c+float(k)*31.);float ti=t*1.55+r*9.;float cy=floor(ti),a=fract(ti);vec2 o=q-c-h22(c+cy*3.7);float d=length(o),w=d-a*1.05;
  n+=o/max(d,1e-3)*sin(w*34.)*exp(-w*w*160.)*(1.-a)*(1.-a);}}return n;}`;
/** The courtyard: paving slabs, standing water, rain rings and a mirrored picture of the scene */
export const BLOOD = { value: null };
/** Lighter settings: a picture of the level all round, taken from the middle of the floor, that the wet stone mirrors */
export const AROUND = { value: null };
/* What a floor is made of. fk: x planks, y polish, z rain rings, w glowing cracks. edge: how far it reaches before the drop (0: forever) */
export const FLOOR = { tA: { value: null }, tN: { value: null }, fS: { value: .25 }, fTint: { value: new THREE.Vector3(1, 1, 1) }, fWet: { value: 0 }, fk: { value: new THREE.Vector4(0, 0, 1, 0) }, fEdge: { value: 0 }, fInlay: { value: new THREE.Vector4(1, .6, .2, 0) }, fHot: { value: new THREE.Vector3(1, .25, .04) } };
export function courtyard(tex, tRefl, reflM) {
  FLOOR.tA.value = tex.a; FLOOR.tN.value = tex.n;
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  return patch(m, 'courtyard', { vp: 'varying vec3 vW;', v: VERT_WORLD, uniforms: { ...FLOOR, tRefl: { value: tRefl }, reflM: { value: reflM }, time: U.time, tBlood: BLOOD, tAround: AROUND },
    fp: `varying vec3 vW;uniform sampler2D tA,tN,tRefl,tBlood;uniform mat4 reflM;
#if defined(LITE)&&(LITE>1)
uniform samplerCube tAround;
#endif
uniform float time,fS,fWet,fEdge;uniform vec3 fTint,fHot;uniform vec4 fk,fInlay;${NOISE}${RIPPLE}\nfloat pud,bd,inl,crk;vec3 nW;float oct(vec2 p){p=abs(p);return max(max(p.x,p.y),(p.x+p.y)*.70711);}
float band(float d,float w){float f=fwidth(d)+1e-5;return 1.-smoothstep(w-f*.5,w+f,abs(d));}`,
    map: `float od=oct(vW.xz);if(fEdge>0.&&od>fEdge)discard;vec2 uv=vW.xz*fS;vec2 pl=vec2(vW.x/.34,vW.z);float pid=floor(pl.x);if(fk.x>.5)uv+=vec2(h12(vec2(pid,3.)),h12(vec2(pid,7.)));vec4 A=texture2D(tA,uv),N=texture2D(tN,uv);
     if(fk.x>.5){float ln=fract((pl.y+h12(vec2(pid,1.))*3.)/3.2);float gap=max(1.-smoothstep(.012,.035,min(fract(pl.x),1.-fract(pl.x))),1.-smoothstep(.0012,.0035,min(ln,1.-ln)));A.rgb*=(.72+.5*h12(vec2(pid,floor((pl.y+h12(vec2(pid,1.))*3.)/3.2))))*(1.-gap*.85);A.a=mix(A.a,.1,gap);}
     A.rgb*=fTint;vec2 ap=vec2(atan(vW.x,vW.z),length(vW.xz));float star=abs(fract(ap.x*8./6.28318+.5)-.5);inl=fInlay.w*max(max(band(ap.y-5.75,.05),band(ap.y-6.05,.018)),max(band(ap.y-1.55,.03),band(ap.y-mix(1.7,5.6,1.-star*2.),.022)*step(1.6,ap.y)));A.rgb=mix(A.rgb,fInlay.rgb*(.7+.5*N.a),inl*.9);
     crk=0.;if(fk.w>0.){float q=abs(fb2(vW.xz*.85+3.)*2.-1.);crk=fk.w*smoothstep(.055,.0,q)*smoothstep(3.2,7.,od)*(.55+.45*sin(time*1.6+vW.x*2.+vW.z*3.));}
     float lvl=.30+.62*smoothstep(.36,.66,fb2(vW.xz*.21+4.7))-.05*smoothstep(3.,9.,length(vW.xz))+fWet;pud=smoothstep(-.02,.09,lvl-A.a);
     float grime=.75+.5*fb2(vW.xz*.6);diffuseColor.rgb=A.rgb*grime*N.a*mix(.62,.34,pud);
     float far=length(vW-cameraPosition);vec2 rp=vec2(0.);if(fk.z>0.&&far<16.)rp=ripples(vW.xz,time)*smoothstep(16.,4.,far)*fk.z;vec2 b=(N.xy*2.-1.)*mix(mix(1.,.28,fk.y),.0,pud);vec2 bu=vW.xz/16.+.5;bd=all(lessThan(abs(bu-.5),vec2(.499)))?texture2D(tBlood,bu+rp*.0006*pud).r:0.;bd=1.-exp(-bd*mix(1.9,.8,pud)*(.75+.5*A.a));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.46,.005,.004)*mix(1.,.8,pud),bd*.96);b*=1.-bd*.6;nW=normalize(vec3(b.x,1.,b.y)+vec3(rp.x,0.,rp.y)*mix(.05,.24,pud));`,
    rough: 'roughnessFactor=mix(mix(mix(mix(.24+N.z*.34,.10+N.z*.16,fk.y),.22,inl),.05,pud),.10,bd);', normal: 'normal=normalize((viewMatrix*vec4(nW,0.)).xyz);',
    out: `vec3 Vw=normalize(cameraPosition-vW);vec3 rf=vec3(0.);
#if defined(LITE)&&(LITE>1)
 {vec3 R=reflect(-Vw,normalize(nW*vec3(.55,1.,.55)));R.y=max(R.y,.02);float ra=max(dot(R.xz,R.xz),1e-4),rb=dot(R.xz,vW.xz),rc=min(dot(vW.xz,vW.xz)-132.,-1.),rt=(-rb+sqrt(rb*rb-ra*rc))/ra;vec3 d=vW+R*min(rt,60.)-vec3(0.,1.4,0.);rf=textureLod(tAround,d,mix(mix(3.6+N.z,2.4+N.z*.8,fk.y),.4,max(pud,bd*.6))).rgb;}
#else
 vec4 q=reflM*vec4(vW,1.);vec2 ru=q.xy/q.w+nW.xz*vec2(.10,.16);float lod=mix(mix(3.1+N.z*1.6,1.5+N.z,fk.y),.3,max(pud,bd*.6));float st=mix(.035,.002,pud);for(int i=0;i<4;i++)rf+=textureLod(tRefl,ru+vec2(0.,(float(i)-1.5)*st),lod).rgb*.25;
#endif

     float F=.022+.978*pow(1.-clamp(dot(Vw,nW),0.,1.),5.);F*=mix(mix(.62,1.,fk.y),1.,max(pud,bd));F+=fk.y*.035*(1.-pud);outgoingLight=outgoingLight*(1.-F)+min(rf,vec3(9.))*F*1.25*mix(vec3(1.),vec3(1.,.45,.42),bd*.7);outgoingLight+=bd*vec3(.020,.0003,.0003)+fHot*crk*3.;` });
}
const VR = 'attribute vec3 rp;attribute float kind;varying vec3 vR;varying float vK;varying vec3 vW;', VRV = `vR=rp;vK=kind;${VERT_WORLD}`;
const BODY = `varying vec3 vR,vW;varying float vK;uniform float time;${NOISE}
vec3 bumpN(vec3 n,float h,float k){vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);vec3 r1=cross(sy,n),r2=cross(n,sx);float d=dot(sx,r1);vec3 g=sign(d)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(d)*n-g*k);}
float nearK(float s){return smoothstep(s,s*.3,length(vViewPosition));}`;
export const STAINS = 14;
/** The fighters: wet lacquer with rain beading on it, and up to 14 blood stains painted onto the body where it was hit */
export const stickMat = (stains, dents) => patch(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .38, clearcoat: .7, clearcoatRoughness: .12 }), 'stick', { dents, vp: VR, v: VRV, fp: BODY + `varying float vD;uniform vec4 stain[${STAINS}];float bl;`, wrap: '.30,.20,.16', uniforms: { time: U.time, stain: { value: stains } },
  map: `float mott=n3(vR*34.)*.6+n3(vR*95.)*.4;diffuseColor.rgb*=.82+.36*mott;bl=0.;float bn=n3(vR*58.)*.55+n3(vR*150.)*.45;
   for(int i=0;i<${STAINS};i++){vec4 s=stain[i];if(s.w<=0.)continue;vec3 q=vR-s.xyz;q.y*=q.y<0.?.42:1.;float d=length(q);bl=max(bl,smoothstep(s.w,s.w*.55,d+(bn-.5)*s.w*1.5));}`,
  col: 'float br=smoothstep(.04,.42,vD+(mott-.5)*.12);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.58,.34,.48)+vec3(.060,.008,.026),br*.75);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.44,.005,.004)*(.6+.8*bn),bl);', // painted after the body colour, so it shows on light and dark alike
  rough: 'float drops=smoothstep(.60,.72,n3(vec3(vR.x*150.,vR.y*95.+time*.7*n3(vR*30.),vR.z*150.)));roughnessFactor=mix(mix(.34,.54,mott),.17,max(drops*.7,bl));',
  normal: 'normal=bumpN(normal,n3(vR*170.)*.0005*nearK(6.)+drops*.00028*nearK(4.)+bl*.0012*nearK(7.),1.);' });
const CV = 'attribute vec3 rp,c2,c3;attribute vec4 wk;attribute vec2 guv;varying vec3 vR,vW,vC2,vC3;varying vec4 vWk;varying vec2 vG;', CVV = `vR=rp;vC2=c2;vC3=c3;vWk=wk;vG=guv;${VERT_WORLD}`;
/** Woven, embroidered and printed patterns, in metres of cloth. 1 clouds, 2 waves, 3 fret, 4 patches, 5 bamboo, 6 plum blossom, 7 scales, 8 flames, 9 lamellar plates, 10 straw, 11 quilting, 12 cranes, 13 pinstripe */
const MOTIF = /* glsl */`
float ln(float d,float w){float f=fwidth(d)+1e-5;return 1.-smoothstep(w-f*.6,w+f*.9,abs(d));}
float fill(float d){float f=fwidth(d)+1e-5;return 1.-smoothstep(-f*.7,f*.7,d);}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float motif(vec2 p,float id){
 if(id<1.5){vec2 q=p/.074;q.x+=step(1.,mod(q.y,2.))*.5;vec2 i=floor(q),f=fract(q)-.5;f.x*=h12(i)>.5?1.:-1.;float r=length(f),a=atan(f.y,f.x)/6.2832;float sp=abs(fract(r*5.2-a)-.5);float w=fwidth(r*5.2);float k=smoothstep(.17-w,.17+w,sp)*step(r,.36);vec2 t=f-vec2(.30,-.26);t.x*=.45;return max(1.-k-step(.36,r),ln(length(t)-.10,.028));}
 if(id<2.5){vec2 q=p/vec2(.060,.030);float m=0.,done=0.;for(int k=0;k<3;k++){float row=floor(q.y)-float(k)+1.;vec2 c=vec2(floor(q.x-mod(row,2.)*.5)+.5+mod(row,2.)*.5,row);vec2 d=(q-c)*vec2(1.,.5);float r=length(d);if(r<.5&&done<.5){done=1.;m=max(ln(r-.46,.030),max(ln(r-.32,.024),ln(r-.18,.024)));}}return m;}
 if(id<3.5){vec2 q=abs(fract(p/.046)-.5);float d=q.x+q.y;return max(ln(d-.48,.030),max(ln(d-.27,.022),fill(d-.09)));}
 if(id<4.5){return 0.;}
 if(id<5.5){float m=0.;for(int k=0;k<2;k++){vec2 q=(p+float(k)*vec2(.031,.047))/.072,i=floor(q),f=fract(q)-.5;f=rot((h12(i+float(k)*9.)-.5)*1.5+float(k)*.9)*f;f.y+=.04;f.x=abs(f.x);m=max(m,fill(length(f+vec2(.62,0.))-.70)*(1.-ln(f.x,.012)*.8));}return m;}
 if(id<6.5){vec2 q=p/.080,i=floor(q);vec2 f=fract(q)-.5-(h22(i)-.5)*.34;float s=.7+.5*h12(i+3.);f=rot(h12(i)*6.28)*f/s;float r=length(f),a=atan(f.y,f.x);float pt=fill(r-.17-.055*cos(a*5.));float c=fill(r-.045);float st=ln(sin(a*5.),.22)*step(.05,r)*step(r,.12);return pt*(1.-.55*st)*(1.-c)+c*.35;}
 if(id<7.5){vec2 q=p/vec2(.026,.022);float row=floor(q.y);q.x+=mod(row,2.)*.5;vec2 f=vec2(fract(q.x)-.5,fract(q.y));float d=length(vec2(f.x*1.05,f.y-.62))-.56;return clamp(ln(d,.055)+smoothstep(.75,.1,f.y)*.22,0.,1.);}
 if(id<8.5){float x=p.x/.05;float y=fract(p.y/.13);float f=y*1.5+.55*n2(vec2(x*1.7,p.y*20.))+.25*sin(x*6.28);return max(ln(f-.8,.05),max(ln(f-1.05,.035),ln(f-.5,.03)));}
 if(id<9.5){vec2 q=p/vec2(.024,.040);float e=min(abs(fract(q.x)-.5),abs(fract(q.y)-.5));return 1.-smoothstep(.40,.47,max(abs(fract(q.x)-.5),abs(fract(q.y)-.5)));}
 if(id<10.5)return n2(vec2(p.x*520.,p.y*16.));
 if(id<11.5){vec2 q=rot(.7854)*p/.034;vec2 f=abs(fract(q)-.5);return ln(.5-max(f.x,f.y),.035);}
 if(id<12.5){vec2 q=p/.125;q.x+=step(1.,mod(q.y,2.))*.5;vec2 i=floor(q),f=fract(q)-.5;f.x*=h12(i)>.5?1.:-1.;f=rot((h12(i+5.)-.5)*.7)*f;float b=fill(length(f*vec2(1.,2.6))-.13);vec2 w=vec2(abs(f.x)-.02,f.y-.03);float wg=fill(max(abs(w.y-.9*w.x*(1.-w.x*1.6)+.0)-.10*(1.-w.x*2.4),w.x-.40));float nk=ln(f.x-.02*sin(f.y*30.),.016)*step(-.36,f.y)*step(f.y,.0);return max(b,max(wg*(1.-.6*ln(fract(w.x*16.)-.5,.12)),nk));}
 return ln(fract(p.x/.017)-.5,.10);}`;
/** Clothes. Vertex data: base colour, trim colour, thread colour; wk = distance from the hem (1 = trim width), pattern, silkiness, stuff (0 cloth, 1 hair, wood or leather, 2 metal).
 *  look: { dye: {value: vec4}, dyeT: {value: vec3}, pat: {value}, skin: {value: vec3} } lets a level recolour its own people. */
export const clothMat = (look, side = THREE.FrontSide, dents = null, stains = null) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, side }), 'robe' + side + !!dents, { dents, vp: CV, v: CVV, uniforms: { time: U.time, stain: { value: stains }, uDye: look.dye, uDyeT: look.dyeT, uPat: look.pat, uSkin: look.skin },
  fp: BODY.replace('varying vec3 vR,vW;varying float vK;', 'varying vec3 vR,vW,vC2,vC3;varying vec4 vWk;varying vec2 vG;') + (dents ? 'varying float vD;' : 'const float vD=0.;') + MOTIF + `uniform vec4 stain[${STAINS}],uDye;uniform vec3 uDyeT,uSkin;uniform float uPat;float hgt,mt,bl,silk,trimK,vK;`,
  map: '',
  col: `{silk=vWk.z;vK=vWk.w;float cl=1.-step(.5,vK),near=nearK(7.);vec3 base=vColor,tr=vC2,th=vC3;
   if(uDye.a>0.&&cl>.5){float l=dot(base,vec3(.3,.55,.15));base=mix(base,uDye.rgb*clamp(l/.13,.30,2.1),uDye.a);tr=mix(tr,uDyeT*clamp(dot(tr,vec3(.33))/.3,.45,1.25),uDye.a);th=mix(th,mix(uDyeT,vec3(.80,.56,.20),.35),uDye.a);}
   #ifdef DOUBLE_SIDED
   if(!gl_FrontFacing&&cl>.5){base=mix(base,tr,.5)*.55;th=base;}
   #endif
   float id=vWk.y;if(uPat>0.&&id>.5&&(id<8.5||id>11.5)&&id!=4.)id=uPat;float e=vWk.x,mo=0.;hgt=0.;mt=0.;
   if(id>.5&&cl>.5)mo=motif(vG,id);
   if(id>3.5&&id<4.5){vec2 q=vG/.085;q+=.18*vec2(n2(q*1.3),n2(q*1.3+7.));vec2 i=floor(q),f=abs(fract(q)-.5);float r=h12(i);base*=.55+.95*r;base=mix(base,th*(.5+.5*h12(i+4.)),step(.66,h12(i+9.))*.8);float d=.5-max(f.x,f.y);mo=0.;float st=ln(d-.07,.018)*step(.5,fract((f.x>f.y?q.y:q.x)*9.));base=mix(base,tr*.9,st);hgt-=ln(d,.03)*.5;}
   else if(id>8.5&&id<9.5&&cl>.5){base=mix(base*.10,mix(base,vec3(.36,.34,.32),.45)*(.7+.6*h12(floor(vG/vec2(.024,.040)))),mo);mt=mo*.85;hgt+=mo*1.6;}
   else if(id>9.5&&id<10.5&&cl>.5){base*=.35+1.1*mo;hgt+=mo*1.4;}
   else if(id>10.5&&id<11.5&&cl>.5){base*=1.-.45*mo;hgt-=mo*1.8;}
   else {base=mix(base,th,mo*.88);hgt+=mo*.55;mt=mo*.45*silk;}
   float ew=fwidth(e)+1e-3;trimK=1.-smoothstep(1.-ew,1.+ew,e);if(cl>.5){vec2 q=vG/.017;float fr=max(ln(e-.5,.05),ln(abs(fract(q.x+q.y)-.5)-.25,.10)*step(.22,e)*step(e,.78));base=mix(base,mix(tr,th,fr*.55*silk),trimK);float pipe=ln(e-1.10,.075);base=mix(base,th,pipe*.9);mt=mix(mt,pipe*.6*silk,max(trimK,pipe));hgt=mix(hgt,1.1+fr*.5,trimK)+pipe*1.1;}
   if(vK>1.5){mt=.55;base=base*1.5+.015;}
   float soak=smoothstep(.35,.75,n3(vR*vec3(7.,4.,7.)+3.)+.20);float weave=sin(vG.x*2600.)*sin(vG.y*2600.);float fuzz=n3(vR*vec3(90.,240.,90.));
   base*=mix(1.,.70,soak*cl)*(.90+.20*fuzz)*(1.+.10*weave*cl*nearK(2.6));
   float tear=0.;${dents ? 'if(cl>.5){float rag=n3(vR*vec3(38.,150.,38.)+n3(vR*22.)*5.);tear=smoothstep(.30,.75,vD)*smoothstep(.70,.735,rag);float fr2=smoothstep(.30,.75,vD)*smoothstep(.60,.70,rag);base=mix(base,base*.35+vec3(.02),fr2);base=mix(base,uSkin*.55,tear);hgt-=tear*3.;mt*=1.-tear;}' : ''}
   bl=0.;float bn=n3(vR*42.)*.6+n3(vR*120.)*.4;for(int i=0;i<${STAINS};i++){vec4 s=stain[i];if(s.w<=0.)continue;vec3 q=vR-s.xyz;q.y*=q.y<0.?.34:1.;float w=s.w*1.35;bl=max(bl,smoothstep(w,w*.35,length(q)+(bn-.5)*w*1.3));}
   base=mix(base,mix(vec3(.30,.004,.004),base*vec3(.35,.02,.02),.25),bl*.94);diffuseColor.rgb=base;hgt+=fuzz*.10;silk*=1.-bl*.6;}`,
  rough: 'roughnessFactor=vK>1.5?.30:vK>.5?.42:mix(.86,.40,silk)-.16*bl-mt*.12;', metal: 'float metalnessFactor=mt;', normal: `{float f=vK>.5?0.:n3(vR*vec3(17.,8.,17.)+n3(vR*9.)*2.4);f=f*f*(3.-2.*f)*.0085+(vK>.5?0.:n3(vR*vec3(44.,20.,44.))*.0026);normal=bumpN(normal,f*(1.-trimK*.5)+hgt*.0009*nearK(7.),1.);}`,
  out: '{float fr=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);outgoingLight+=outgoingLight*fr*silk*1.6;}' }, );
