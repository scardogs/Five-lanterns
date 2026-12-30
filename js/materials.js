// Surface shaders built on three's physical material: wet stone, lacquer, skin, cloth, hair.
import * as THREE from 'three';
import { NOISE, U } from './shared.js';

const VERT_WORLD = `vec4 wP=vec4(transformed,1.);
#ifdef USE_INSTANCING
 wP=instanceMatrix*wP;
#endif
 vW=(modelMatrix*wP).xyz;`;
/** Blows leave the body bent: each dent pushes flesh along the blow, swells around the edge and stays. Worked out in the rest pose, before the bones move it. */
export const DENTS = 18;
export const DENT = `uniform vec4 dentP[${DENTS}],dentD[${DENTS}];varying float vD;
vec3 dent(vec3 p,inout vec3 n){vec3 o=vec3(0.),g=vec3(0.),n0=n;float b=0.;for(int i=0;i<${DENTS};i++){float a=dentD[i].w;if(abs(a)<1e-4)continue;vec3 q=p-dentP[i].xyz,d=dentD[i].xyz;float r=dentP[i].w,s=dot(q,q)/(r*r);if(s>5.)continue;float w=exp(-s*1.5),h=.62+.38*dot(n0,-d),k=w*(1.-w)*1.5;o+=d*a*w*h+n0*a*k*.55;g+=q*(-3./(r*r))*w*a*(h*dot(d,n0)+.55*1.5*(1.-2.*w));b+=w*abs(a)/r;}float m=1./(1.+length(o)*7.);o*=m;n=normalize(n0-g*.85*m);vD=b;return o;}`;
export const dentUniforms = d => ({ dentP: { value: d.p }, dentD: { value: d.d } });
/** The shadow has to bend with the body, or dents would shade themselves */
export function dentShadow(d) { const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); m.customProgramCacheKey = () => 'dentShadow'; m.onBeforeCompile = s => { Object.assign(s.uniforms, dentUniforms(d)); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${DENT}`).replace('#include <begin_vertex>', '#include <begin_vertex>\n{vec3 dn=normal;transformed+=dent(position,dn);}'); }; return m; }
function patch(m, key, { dents = null, vp = '', v = '', fp = '', map = '', col = '', rough = '', normal = '', out = '', wrap = null, uniforms = {} }) {
  m.customProgramCacheKey = () => key;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms); if (dents) { Object.assign(s.uniforms, dentUniforms(dents)); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${DENT}`).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 dentO=dent(position,objectNormal);').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed+=dentO;'); }
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${vp}`).replace('#include <project_vertex>', `#include <project_vertex>\n${v}`);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>\n${fp}`).replace('#include <map_fragment>', map).replace('#include <color_fragment>', `#include <color_fragment>\n${col}`).replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${rough}`).replace('#include <normal_fragment_maps>', normal).replace('#include <opaque_fragment>', `${out}\n#include <opaque_fragment>`);
    // Subsurface scattering, approximated: light wraps past the shadow edge, red furthest
    if (wrap) f = f.replace('#include <lights_physical_pars_fragment>', THREE.ShaderChunk.lights_physical_pars_fragment.replace('reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );', `{vec3 w=vec3(${wrap});float d=dot(geometryNormal,directLight.direction);vec3 k=clamp((vec3(d)+w)/((1.+w)*(1.+w)),0.,1.);reflectedLight.directDiffuse+=k*directLight.color*BRDF_Lambert(material.diffuseColor);}`));
    s.fragmentShader = f;
  };
  return m;
}
const TRI = /* glsl */`varying vec3 vW;uniform sampler2D tA,tN;uniform float uS,uWet,uBump;${NOISE}
vec3 gA,gN;vec4 gM;
void tri(vec3 nw){vec3 w=pow(abs(nw),vec3(5.));w/=w.x+w.y+w.z;vec3 p=vW*uS;
 vec4 ax=texture2D(tA,p.zy),ay=texture2D(tA,p.xz),az=texture2D(tA,p.xy);gA=ax.rgb*w.x+ay.rgb*w.y+az.rgb*w.z;
 vec4 nx=texture2D(tN,p.zy),ny=texture2D(tN,p.xz),nz=texture2D(tN,p.xy);gM=nx*w.x+ny*w.y+nz*w.z;
 vec2 a=(nx.xy*2.-1.)*uBump,b=(ny.xy*2.-1.)*uBump,c=(nz.xy*2.-1.)*uBump;gN=normalize(nw+vec3(0.,a.y,a.x)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c.x,c.y,0.)*w.z);}`;
/** Static scenery: textures projected along the three world axes, darkened and polished by rain */
export function scenery(tex, { scale = .5, wet = .6, bump = 1, color = 0xffffff, metal = 0, rough = 1, emissive } = {}) {
  const m = new THREE.MeshStandardMaterial({ color, metalness: metal, roughness: rough, vertexColors: true }); if (emissive) m.emissive.set(emissive);
  return patch(m, 'scenery', { vp: 'varying vec3 vW;', v: VERT_WORLD, fp: TRI, uniforms: { tA: { value: tex.a }, tN: { value: tex.n }, uS: { value: scale }, uWet: { value: wet }, uBump: { value: bump } },
    map: 'vec3 nW0=normalize(cross(dFdx(vW),dFdy(vW)));tri(nW0);float up=clamp(gN.y*.7+.35,0.,1.);float wetK=uWet*mix(.45,1.,up)*smoothstep(.25,.6,n2(vW.xz*1.3+vW.y*2.)+.25);diffuseColor.rgb*=gA*gM.a*mix(1.,.55,wetK);',
    rough: 'roughnessFactor*=mix(gM.z,.16+gM.z*.22,wetK);', normal: 'tri(inverseTransformDirection(normal,viewMatrix));normal=normalize((viewMatrix*vec4(gN,0.)).xyz);' });
}
export const RIPPLE = /* glsl */`
vec2 ripples(vec2 p,float t){vec2 n=vec2(0.);for(int k=0;k<3;k++){float s=1.7+float(k)*1.1;vec2 q=p*s+float(k)*7.3,i=floor(q);
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=i+vec2(x,y);float r=h12(c+float(k)*31.);float ti=t*1.55+r*9.;float cy=floor(ti),a=fract(ti);vec2 o=q-c-h22(c+cy*3.7);float d=length(o),w=d-a*1.05;
  n+=o/max(d,1e-3)*sin(w*34.)*exp(-w*w*160.)*(1.-a)*(1.-a);}}return n;}`;
/** The courtyard: paving slabs, standing water, rain rings and a mirrored picture of the scene */
export const BLOOD = { value: null };
export function courtyard(tex, tRefl, reflM) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  return patch(m, 'courtyard', { vp: 'varying vec3 vW;', v: VERT_WORLD, uniforms: { tA: { value: tex.a }, tN: { value: tex.n }, tRefl: { value: tRefl }, reflM: { value: reflM }, time: U.time, tBlood: BLOOD },
    fp: `varying vec3 vW;uniform sampler2D tA,tN,tRefl,tBlood;uniform mat4 reflM;uniform float time;${NOISE}${RIPPLE}\nfloat pud,bd;vec3 nW;`,
    map: `vec2 uv=vW.xz*.25;vec4 A=texture2D(tA,uv),N=texture2D(tN,uv);
     float lvl=.30+.62*smoothstep(.36,.66,fb2(vW.xz*.21+4.7))-.05*smoothstep(3.,9.,length(vW.xz));pud=smoothstep(-.02,.09,lvl-A.a);
     float grime=.75+.5*fb2(vW.xz*.6);diffuseColor.rgb=A.rgb*grime*N.a*mix(.62,.34,pud);
     float far=length(vW-cameraPosition);vec2 rp=ripples(vW.xz,time)*smoothstep(16.,4.,far);vec2 b=(N.xy*2.-1.)*mix(1.,.0,pud);vec2 bu=vW.xz/16.+.5;bd=all(lessThan(abs(bu-.5),vec2(.499)))?texture2D(tBlood,bu+rp*.0006*pud).r:0.;bd=1.-exp(-bd*mix(1.9,.8,pud)*(.75+.5*A.a));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.46,.005,.004)*mix(1.,.8,pud),bd*.96);b*=1.-bd*.6;nW=normalize(vec3(b.x,1.,b.y)+vec3(rp.x,0.,rp.y)*mix(.05,.24,pud));`,
    rough: 'roughnessFactor=mix(mix(.24+N.z*.34,.05,pud),.10,bd);', normal: 'normal=normalize((viewMatrix*vec4(nW,0.)).xyz);',
    out: `vec3 Vw=normalize(cameraPosition-vW);vec4 q=reflM*vec4(vW,1.);vec2 ru=q.xy/q.w+nW.xz*vec2(.10,.16);float lod=mix(3.1+N.z*1.6,.3,max(pud,bd*.6));
     vec3 rf=vec3(0.);float st=mix(.035,.002,pud);for(int i=0;i<4;i++)rf+=textureLod(tRefl,ru+vec2(0.,(float(i)-1.5)*st),lod).rgb*.25;
     float F=.022+.978*pow(1.-clamp(dot(Vw,nW),0.,1.),5.);F*=mix(.62,1.,max(pud,bd));outgoingLight=outgoingLight*(1.-F)+min(rf,vec3(9.))*F*1.25*mix(vec3(1.),vec3(1.,.45,.42),bd*.7);outgoingLight+=bd*vec3(.020,.0003,.0003);` });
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
  rough: 'float drops=smoothstep(.60,.72,n3(vec3(vR.x*150.,vR.y*95.+time*.7*n3(vR*30.),vR.z*150.)));roughnessFactor=mix(mix(.30,.52,mott),.12,max(drops,bl));',
  normal: 'normal=bumpN(normal,n3(vR*170.)*.0005*nearK(6.)+drops*.0005*nearK(4.)+bl*.0012*nearK(7.),1.);' });
export const clothMat = (side = THREE.FrontSide, dents = null) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .82, side }), 'cloth' + side + !!dents, { dents, vp: VR, v: VRV, fp: BODY, uniforms: { time: U.time },
  map: `float soak=smoothstep(.35,.7,n3(vR*vec3(7.,4.,7.)+3.)+.22);float fuzz=n3(vR*vec3(60.,220.,60.));diffuseColor.rgb*=mix(1.,.56,soak*.85)*(.86+.28*fuzz);`,
  rough: 'roughnessFactor=mix(mix(.90,.52,soak),.30,vK);', normal: `{float f=n3(vR*vec3(19.,10.,19.)+n3(vR*11.)*2.);f=f*f*(3.-2.*f)*.0075+n3(vR*vec3(48.,24.,48.))*.0024;normal=bumpN(normal,(f*(1.-vK*.8)+fuzz*.0003*nearK(5.)),1.);}` });
