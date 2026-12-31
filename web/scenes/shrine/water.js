import { depthVertex } from './depth.js';
import * as T from 'three';

// A small, repeatable field. The surface and caustics use the same wave phases.
export function noiseField() {
  const size = 512,
    data = new Uint8Array(size * size * 4);
  let seed = 117;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const grid = Float32Array.from({ length: size * size }, random);
  function noise(x, y, n) {
    const i = Math.floor(x * n),
      j = Math.floor(y * n);
    const a = x * n - i,
      b = y * n - j;
    const u = a * a * (3 - 2 * a),
      v = b * b * (3 - 2 * b);
    const p = (i + n) % n,
      q = (j + n) % n;
    const r = (p + 1) % n,
      s = (q + 1) % n;
    return (
      (1 - v) * (grid[p + q * size] * (1 - u) + grid[r + q * size] * u) +
      v * (grid[p + s * size] * (1 - u) + grid[r + s * size] * u)
    );
  }
  for (let i = 0; i < size * size; i++) {
    const u = (i % size) / size,
      v = Math.floor(i / size) / size;
    const n = noise(u, v, 8),
      m = noise(u + 0.32, v + 0.14, 12);
    const a = u + 0.062 * n,
      b = v + 0.073 * m;
    data[i * 4] =
      255 *
      (0.42 * n +
        0.25 * noise(u, v, 16) +
        0.16 * noise(u, v, 32) +
        0.1 * noise(u, v, 64) +
        0.07 * noise(u, v, 128));
    data[i * 4 + 1] =
      255 *
      (0.51 * noise(a, b, 12) +
        0.26 * noise(a, b, 24) +
        0.16 * noise(a, b, 48) +
        0.07 * noise(a, b, 96));
    data[i * 4 + 2] = 255 * (0.6 * noise(a, b, 9) + 0.25 * noise(a, b, 18) + 0.15 * noise(a, b, 36));
    data[i * 4 + 3] = 255 * random();
  }
  const tex = new T.DataTexture(data, size, size);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = T.LinearMipMapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const lampsPulse = `
uniform vec4 procession;
float kindle(float z){
  if(procession.x==0.)return 1.;
  float dz=z+procession.z;
  return 1.+procession.x*(-.49+2.35*exp(-.44*dz*dz));
}
`;
export const medium =
  lampsPulse +
  `
uniform float clock,deep,oblique;
uniform vec4 drift;
uniform vec3 weather;
uniform sampler2D field;
const vec3 sun=vec3(-.273,.909,-.303);
uniform vec4 visitor;
float halo(vec3 p){
  if(visitor.w==0.)return 1.;
  vec2 q=p.xz-visitor.xz+vec2(-.091,-.29)*max(0.,visitor.y-p.y);
  q=mat2(.92,-.39,.39,.92)*q;
  float radius=length(q*vec2(.32,.595));
  return 1.-.88*visitor.w*(1.-smoothstep(.27,1.59,radius))*smoothstep(0.,2.,visitor.y-p.y);
}
// Two intersecting wave trains drift in the same coordinates in every pass.
vec2 waves(vec2 uv) {
  vec2 a=texture2D(field,uv+drift.yz).gb;
  vec2 b=texture2D(field,uv.yx*.74-drift.zy+.09*a).bg;
  return .5*(a+b);
}
float pool(vec2 p) {
  float gap=p.x+.14*p.y-.52*drift.x;
  return .70+.36*exp(-gap*gap*2.9);
}
float causticNet(vec2 uv){
  vec2 w=waves(uv);
  float width=.022+min(.019,fwidth(w.x)*.42);
  float ridge=1.-smoothstep(.003,width,abs(w.x-.5));
  float knots=1.-smoothstep(.003,.031,abs(w.y-.46));
  return (ridge*smoothstep(.27,.66,w.y)+.47*knots*smoothstep(.32,.61,w.x)
    +.82*smoothstep(.54,.74,w.y))*pool(uv);
}
// A narrow opening in the canopy projects a warm wedge on the side
// facing the light. Its taper follows the local horizon along the steps.
vec3 rake(vec3 p,vec3 n,vec3 base,vec3 lit){
  float h=p.y+.296*min(p.z+3.,0.);
  float y=h+.19*p.x;
  float slot=p.x+.61*h-.20*p.z-.57-.87*drift.x;
  float aperture=1.-smoothstep(.22,1.97,abs(slot)-.134*y);
  float cheek=smoothstep(.76,1.4,y)*(1.-smoothstep(2.95,4.52,y));
  float opposite=1.-smoothstep(.07,.62,abs(p.x-2.81+.38*y)-.21*(y-1.35));
  float direct=max(0.,dot(n,vec3(-.58,.65,.49)));
  float rim=pow(max(0.,dot(n,vec3(.74,.17,-.65))),4.);
  float window=max(aperture,.77*opposite*cheek);
  vec3 shaped=lit*mix(vec3(.38,.53,.71),vec3(1.26,1.14,.96),window);
  shaped+=base*(vec3(1.01,.78,.36)*window*direct+vec3(.09,.25,.28)*rim)*(1.-deep*.79);
  return mix(lit,shaped,oblique);
}
vec3 water(vec3 ray,float dist) {
  float lift=smoothstep(-.55,.86,ray.y);
  float scatter=max(0.,dot(ray,sun));
  vec3 tint=mix(vec3(.002,.032,.059),vec3(.027,.415,.395),lift);
  tint+=vec3(.46,.47,.21)*pow(scatter,9.);
  tint*=mix(vec3(1.),vec3(.22,.44,.59),deep);
  tint+=vec3(.055,.18,.127)*smoothstep(.25,1.,ray.z)*(1.-deep*.65);
  tint=mix(tint,vec3(.002,.013,.089)*(.38+lift*.94),weather.x*.94);
  tint=mix(tint,vec3(.005,.038,.062)*(.27+lift)+vec3(.39,.52,.67)*weather.z*pow(lift,3.),weather.y*.87);
  return tint*(.8+.33*smoothstep(-1.,9.,cameraPosition.y));
}
vec3 shafts(vec3 ray,float dist) {
  float d=min(dist,31.);
  vec2 origin=cameraPosition.xz-cameraPosition.y*sun.xz/sun.y;
  vec2 delta=ray.xz-ray.y*sun.xz/sun.y;
  float total=0.;
  for(int i=0;i<7;i++){
    vec2 q=origin+delta*d*(float(i)+.45)/7.;
    vec2 uv=q*vec2(.08,.017)+.33*drift.yz;
    float n=texture2D(field,uv).r;
    total+=smoothstep(.545,.734,n)*halo(cameraPosition+ray*d*(float(i)+.45)/7.);
  }
  // Let the shafts collect beneath the sun instead of filling every shadow.
  float opening=smoothstep(.31,.94,dot(ray,normalize(vec3(-.09+.33*drift.x,.58,-.81))));
  return vec3(.88,.99,.66)*(total/7.)*(1.-exp(-d*.086))*(.18+.63*max(0.,ray.y))*
         (.26+.90*opening)*(1.-.81*deep)*(1.-.92*weather.x);
}
vec3 haze(vec3 rgb,vec3 ray,float d) {
  vec3 filterColor=exp(-vec3(.094,.059,.063)*d*(1.+deep*.43));
  float veil=1.-exp(-d*(.036+deep*.032));
  veil*=mix(.26,1.06,smoothstep(5.,18.,d));
  vec3 tint=water(ray,d), beams=shafts(ray,d);

  rgb*=mix(vec3(1.),vec3(.18,.31,.61),weather.x*.89);
  rgb*=mix(vec3(1.),vec3(.34,.52,.72),weather.y*(1.-weather.z));
  vec3 nearWater=rgb*filterColor+tint*veil+beams*smoothstep(4.,17.,d);

  // Roll off bright reflections after absorption. Leave midtones and shadows intact.
  vec3 crest=max(nearWater-.54,vec3(0.));
  nearWater=min(nearWater,vec3(.54))+crest/(1.+2.18*crest);
  return mix(nearWater,tint+beams,smoothstep(26.,49.,d));
}
`;
const sunShadow = `
    uniform sampler2D sunlight;
    uniform mat4 sunMatrix;
    float shadow(vec3 p) {
      vec3 uvz=(sunMatrix*vec4(p,1.)).xyz*.5+.5;
      if(max(abs(uvz.x-.5),abs(uvz.y-.5))>.499)return .84;
      float lit=0.;
      for(int x=-1;x<=1;x++)
        for(int y=-1;y<=1;y++)
          lit+=step(uvz.z-.00054, textureLod(sunlight,uvz.xy+vec2(float(x),float(y))/2048.,0.).r);
      return lit/9.;
    }
`;
// Window over the ten light pairs, sorted along the approach. Adjacent
// windows overlap so sources are outside their radius when they drop out.
const lanterns = `
    uniform vec3 lamps[20];
    int pairStart(float z) {
      int first=0;
      for(int j=2;j<18;j+=2)first+=int(-z > -(lamps[j].z+lamps[j+1].z)*.5)*2;
      return first;
    }
`;
const output = `
#include <colorspace_fragment>
`;

export function terrainMaterial(uniforms, color, name) {
  const type =
    name === 'Amber'
      ? 1
      : ['Lacquer', 'Old red'].includes(name)
        ? 2
        : name === 'Salt granite'
          ? 3
          : name === 'Verdigris'
            ? 4
            : name === 'Worn gilt'
              ? 5
              : name === 'Basalt' || name === 'Greenstone'
                ? 6
                : 0;
  return new T.ShaderMaterial({
    uniforms: { ...uniforms, albedo: { value: color }, kind: { value: type } },
    vertexColors: true,
    side: T.DoubleSide,
    vertexShader:
      depthVertex +
      `
    ${type === 1 ? 'attribute vec3 lampOffset; varying vec3 wick;' : ''}
    varying vec3 vP,vN;
    varying float ao;
    void main(){
      vP=(modelMatrix*vec4(position,1.)).xyz;
      vN=mat3(modelMatrix)*normal;
      ao=color.r;
      ${type === 1 ? 'wick=lampOffset;' : ''}
      gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);
      seaDepth(gl_Position,gl_Position.w);
    }`,
    fragmentShader:
      medium +
      sunShadow +
      lanterns +
      `
    ${type === 1 ? 'varying vec3 wick;' : ''}
    varying vec3 vP,vN;
    varying float ao;
    uniform float kind;
    uniform vec3 albedo;
    ${type === 2 ? 'uniform sampler2D cedar;' : ''}
    ${type === 6 ? 'uniform sampler2D mineral;' : ''}
    ${type === 3 ? 'uniform sampler2D mineral,relief;' : ''}
    void main(){
      vec3 n=normalize(vN)*(gl_FrontFacing?1.:-1.);
      vec3 p=vP, ray=normalize(p-cameraPosition);
      float d=length(p-cameraPosition);
      vec2 st=p.xz+vec2(p.y*.69,-p.y*.75);
      if(kind==2.)st=vec2(p.x-p.z*.81,p.y*.62+p.z*.18);
      vec4 rough=texture2D(field,st*.19);
      vec4 grain=texture2D(field,st*1.73);
      vec3 base=albedo;
      ${
        type === 3
          ? `
        vec3 tangent=normalize(abs(n.y)>.69?cross(n,vec3(0.,0.,1.)):cross(n,vec3(0.,1.,0.)));
        vec2 tile=abs(n.y)>.69?p.xz:vec2(p.x+p.z,p.y);
        vec2 uvRock=tile*1.56;
        vec3 bump=texture2D(relief,uvRock).xyz*2.-1.;
        n=normalize(n+.53*(bump.x*tangent+bump.y*cross(n,tangent)));
        base=texture2D(mineral,uvRock).rgb*1.13;
        float patina=smoothstep(.48,.71,rough.r*.6+grain.g*.4+.17*n.y+.12*(1.-ao));
        base*=mix(vec3(1.),vec3(.31,.52,.127),patina);
      `
          : ''
      }
      ${
        type === 4
          ? `
        float seam=abs(fract((p.x+p.z)*3.3)-.5);
        base*=.74+.52*rough.b+.38*grain.g-.37*smoothstep(.446,.489,seam)*(1.-smoothstep(5.,13.,d));
      `
          : ''
      }
      float wear=rough.r*.60+grain.r*.32+.12*n.y+.08*grain.a;
      ${
        type === 2
          ? `
        vec2 lacquer=vec2(p.x+p.z,p.y+.111*p.z)*vec2(.44,.302);
        if(abs(n.y)>.74)lacquer=p.xz*.4;
        base=texture2D(cedar,lacquer).rgb*vec3(.95,.72,.5);
        base=mix(base,vec3(.134,.076,.043)*(.65+.72*grain.b),smoothstep(.57,.67,wear));
      `
          : ''
      }
      ${
        type === 6
          ? `
        vec2 chart=abs(n.y)>.61?p.xz:vec2(abs(n.x)>abs(n.z)?p.z:p.x,p.y);
        base*=.42+1.65*texture2D(mineral,chart*.73).rgb;
        base*=.76+.39*texture2D(field,chart*.4).r;
      `
          : ''
      }
      if(kind==0. || kind==2. || kind==6.) {
        base=mix(base,vec3(.16,.19,.037),smoothstep(.60,.74,wear)*.84);
      }
      base*=.5+.48*rough.g+.57*grain.b+.23*grain.a;
      vec2 uv=(p.xz-p.y*sun.xz/sun.y)*.156;
      float caustic=causticNet(uv);
      float facing=dot(sun,n);
      float direct=facing>0.?halo(p)*shadow(p+n*.015)*facing:0.;
      float scatter=.35+.65*smoothstep(.19,.78,texture2D(field,uv*.31+drift.yz*.21).r);
      vec3 ambient=vec3(.16,.36,.40)*(.60+n.y*.30);
      vec3 key=vec3(1.94,1.88,1.26)*(direct*(.34+caustic*2.24)*scatter);
      vec3 bounce=vec3(.68,.58,.35)*max(0.,dot(n,vec3(-.56,.58,.61)))*(.25+caustic);
      if(kind==2.)bounce+=vec3(.55,.38,.22)*(.25+grain.b*.65);
      vec3 lit=base*(key+ambient+bounce)*pow(kind==2. ? mix(.62,1.,ao) : ao,1.18);
      ${type === 5 ? 'lit+=vec3(.38,.16,.039)*pow(max(0.,dot(reflect(ray,n),sun)),9.);' : ''}
      lit=rake(p,n,base,lit);
      if(p.z < -26.){
        vec2 q=vec2(abs(p.x)-2.19,p.y-10.55);
        float r=length(vec3(q,min(abs(p.z+28.37),abs(p.z+34.41))));
        lit+=vec3(1.,.36,.067)*base*2.77*exp(-1.56*r);
      }
      lit*=mix(vec3(1.),vec3(.33,.51,.66),deep);
      int first=pairStart(p.z);
      for(int i=0;i<4;i++){
        vec3 diff=lamps[first+i]-p;
        float falloff=max(0.,1.-length(diff)*.68);
        if(falloff>0.)lit+=vec3(1.,.35,.063)*falloff*falloff*base*max(.0,dot(n,normalize(diff)))*2.7*kindle(lamps[first+i].z);
      }
      if(procession.x>0.){
        // The buried lamp on the side path wakes first. A line remains
        // between the two central doors when the last pair has lit.
        vec3 v=p-vec3(-4.42,.746,-4.14);
        float wake=exp(-1.5*(procession.y-2.86)*(procession.y-2.86));
        float slit=length(vec2(p.x*14.,p.z+29.21));
        lit+=procession.x*vec3(1.,.37,.061)*(wake*9.*exp(-5.*length(v))+
          smoothstep(25.,29.,procession.z)*smoothstep(8.87,9.1,p.y)*(1.-smoothstep(11.27,11.55,p.y))*exp(-5.*slit));
      }
      ${
        type === 1
          ? `
        float across=abs(n.x)>abs(n.z)?wick.z:wick.x;
        vec2 pane=vec2(across,wick.y);
        float hot=exp(-dot(pane,pane)*51.);
        vec2 grid=pane*vec2(13.,11.);
        vec2 lattice=abs(fract(grid+.5)-.5);
        vec2 aa=max(.5*fwidth(grid),vec2(.023));
        vec2 line=smoothstep(vec2(.423)-aa,vec2(.423)+aa,lattice);
        vec2 diagonal=vec2(across+wick.y,across-wick.y)*11.8;
        vec2 dx=max(fwidth(diagonal)*.58,vec2(.026));
        vec2 bars=smoothstep(vec2(.444)-dx,vec2(.444)+dx,abs(fract(diagonal)-.5));
        float wood=max(max(line.x,line.y),max(bars.x,bars.y)*(1.-smoothstep(2.,6.,d)))*(1.-smoothstep(4.,12.,d));
        lit=kindle(p.z)*mix(vec3(.75,.17,.018),vec3(4.64,1.16,.16),hot)
            *(1.-wood*.94)*(.78+.38*grain.g)/(1.+.007*d*d);`
          : ''
      }
      gl_FragColor=vec4(haze(lit,ray,d),1.);
    ` +
      output +
      '}',
  });
}

export function waterMaterial(uniforms) {
  return new T.ShaderMaterial({
    uniforms,
    side: T.BackSide,
    depthWrite: false,
    vertexShader:
      depthVertex +
      `
    varying vec3 direction;
    void main(){
      direction=position;
      gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
      seaDepth(gl_Position,gl_Position.w);
    }`,
    fragmentShader:
      medium +
      `
    varying vec3 direction;
    void main(){
      vec3 ray=normalize(direction);
      vec3 rgb=water(ray,60.)+shafts(ray,40.);
      if(ray.y>.04){
        float depth=18.-cameraPosition.y;
        vec2 uv=(cameraPosition.xz+ray.xz*depth/ray.y)*vec2(.145,.245);
        uv.y+=.064*sin(uv.x*8.+clock*.29)+.019*sin(uv.x*22.-clock*.46);
        uv+=weather.y*.041*vec2(sin(uv.y*14.+clock*1.8),sin(uv.x*15.-clock*2.4));
        vec2 w=waves(uv);
        float sunSpot=pow(max(0.,dot(ray,normalize(vec3(-.045+.145*drift.x,.71,-.70)))),43.);
        float fine=texture2D(field,uv*vec2(2.3,2.8)+drift.yz+.16*w).g;
        float crest=w.x+.35*(w.y-.5)+.29*(fine-.5);
        float glint=smoothstep(.43,.71,crest);
        float facet=smoothstep(.578,.645,crest)*smoothstep(.43,.65,fine);
        vec3 highlights=(vec3(.09,.34,.30)+sunSpot*vec3(2.3,1.58,.51))*glint*glint*1.9;
        vec3 surface=vec3(.024,.238,.207)*(.51+w.y)*(.7+sunSpot)+highlights+vec3(.68,.44,.11)*sunSpot*sunSpot;
        surface+=vec3(.46,.64,.52)*facet*(.76+sunSpot*2.1);
        vec3 over=max(vec3(0.),surface-.58);
        surface=min(surface,vec3(.58))+over/(1.+over*vec3(1.96,2.16,2.71));
        surface*=mix(vec3(1.),vec3(.12,.34,.49),deep);
        surface*=mix(vec3(1.),vec3(.11,.19,.57),weather.x);
        surface*=mix(vec3(1.),vec3(.19,.32,.47),weather.y);
        surface+=weather.z*vec3(.47,.66,.89)*(.11+glint)*(.18+sunSpot);
        rgb=mix(rgb,surface,smoothstep(.42,.77,ray.y));
      }
      gl_FragColor=vec4(rgb,1.);
    ` +
      output +
      '}',
  });
}

export function lampGlow(centres, { seaShift, procession }) {
  const geometry = new T.PlaneGeometry(1.72, 1.72);
  const mat = new T.ShaderMaterial({
    uniforms: { seaShift, procession },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader:
      depthVertex +
      lampsPulse +
      `
    varying vec2 disc;
    varying float strength;
    void main(){
      disc=uv*2.-1.;
      vec4 center=modelViewMatrix*instanceMatrix[3];
      // Clear the projecting corners even in diagonal views. Keep the
      // apparent radius anchored at the light when moving the quad forward.
      float d=max(.52,-center.z);
      strength=smoothstep(.68,3.2,d)*kindle(instanceMatrix[3].z);
      center.xyz*=1.-.50/d;
      center.xy+=position.xy*(1.-.50/d);
      gl_Position=projectionMatrix*center;
      seaDepth(gl_Position,d);
    }`,
    fragmentShader: `
    varying vec2 disc;
    varying float strength;
    void main(){
      float falloff=exp(-4.2*length(disc))*(1.-smoothstep(.5,1.,length(disc)));
      gl_FragColor=vec4(vec3(1.,.38,.064),.35*strength*falloff);
    }`,
  });
  const halos = new T.InstancedMesh(geometry, mat, centres.length);
  centres.forEach((p, i) => halos.setMatrixAt(i, new T.Matrix4().makeTranslation(p.x, p.y, p.z)));
  return halos;
}

export function moteMaterial(uniforms) {
  return new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader:
      depthVertex +
      `
    uniform float clock;
    uniform vec4 drift;
    uniform vec3 weather;
    varying float density;
    void main(){
      vec3 p=position;
      float id=fract(position.x*14.77+position.z*17.23);
      p.x+=.45*drift.w+.21*sin(clock*.23+p.y)+.19*sin(.28*clock+p.z);
      p.y=mod(p.y+clock*(.013+.029*id)+.085*sin(clock*.24+p.x),13.);
      p.x+=weather.y*1.23*sin(.98*clock+p.z*.21);
      p.z+=.23*sin(clock*.195+p.x*.86);
      float fade=smoothstep(0.,.75,p.y)*(1.-smoothstep(12.,13.,p.y));
      vec4 pos=modelViewMatrix*vec4(p,1.);
      gl_PointSize=clamp((5.+13.*id)/-pos.z,1.,4.5);
      density=fade*(.48+.62*id)*smoothstep(.74,2.3,-pos.z)*(1.-smoothstep(4.,22.,-pos.z));
      gl_Position=projectionMatrix*pos;
      seaDepth(gl_Position,gl_Position.w);
    }`,
    fragmentShader: `
    varying float density;
    void main(){
      float r=length(gl_PointCoord-.5);
      gl_FragColor=vec4(.76,.94,.69,density*.51*(1.-smoothstep(.04,.5,r)));
    }`,
  });
}

// Growth follows the shaded edges. Keep a quieter strip on the walking line.
const growth = `
  vec2 chart=sitePoint.xz+sitePoint.y*vec2(.65,-.83);
  vec4 patchField=texture2D(field,chart*.27);
  vec4 speckle=texture2D(field,chart*1.25);
  float edge=smoothstep(.26,1.92,abs(sitePoint.x+.18*sin(sitePoint.z*3.)));
  float area=.58*patchField.r+.22*patchField.b+.2*speckle.g;
  float wet=area+.12*edge+.054*(1.-worldN.y)+.14*(speckle.a-.5);
  float moss=smoothstep(.567,.672,wet);
  vec3 stain=mix(vec3(.12,.22,.09),vec3(.83,.86,.17),smoothstep(.43,.70,speckle.r));
  surfaceLight*=mix(vec3(1.),stain,moss*.93);
  surfaceLight*=.57+.76*patchField.g+.21*speckle.g;
  // Loose grains on exposed stone within a few centimetres of a sand bank.
  vec2 bedUV=(sitePoint.xz*vec2(1.,-1.)+vec2(2.5,10.))/vec2(5.,40.);
  vec3 bed=texture2D(deposits,bedUV).rgb;
  float gap=sitePoint.y-(dot(bed.rg,vec2(255.,1.))/25.-.5);
  float grains=bed.b*smoothstep(.32,.87,worldN.y)
      *(1.-smoothstep(.002,.038,abs(gap)+.041*(speckle.a-.5)+.054*(speckle.g-.5)));
  float brightness=dot(surfaceLight,vec3(.23,.69,.08));
  surfaceLight=mix(surfaceLight,vec3(1.22,1.05,.68)*brightness*(.84+.52*speckle.a),grains);
`;

// Rotate about each blade's own holdfast. The delayed tip follows a
// longer arc than the base; rigid objects sharing a material have travel=0.
const frondVertex = `
  attribute vec3 _pivot;
  attribute float _travel;
  uniform float clock;
  uniform vec4 drift;
  uniform vec3 weather;
  mat3 sway(){
    vec3 base=(modelMatrix*vec4(_pivot,1.)).xyz;
    float t=_travel;
    float phase=clock-1.74*t+.46*base.z-.31*base.x;
    float angle=.26*weather.y+.255*sin(.344*phase)+.117*sin(.578*phase+.41*base.y)
                +.039*sin(1.37*phase+base.x*8.)+.13*drift.w;
    float k=t*sign(position.y-_pivot.y);
    float a=angle*k, b=.146*sin(.37*phase+.69*base.x)*k;
    float c=cos(a),s=sin(a),u=cos(b),v=sin(b);
    return mat3(c,-s*u,-s*v,s,c*u,c*v,0.,-v,u);
  }
`;

// Retain the GLB's physical material, texture maps, and normal response.
// Apply the same animated surface pattern and depth attenuation as the steps.
export function submerge(object, uniforms, ground = false) {
  object.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const material = mesh.material;
    const prepare = material.onBeforeCompile.bind(material);
    const key = material.customProgramCacheKey();
    const stone = ground && material.name === 'Hewn andesite';
    const moves = !!mesh.geometry.attributes._travel;
    material.customProgramCacheKey = () => 'underwater-' + ground + stone + moves + key;
    material.onBeforeCompile = (shader, renderer) => {
      prepare(shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader =
        depthVertex +
        'varying vec3 sitePoint;\n' +
        shader.vertexShader.replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nseaDepth(gl_Position,gl_Position.w);\nsitePoint=(modelMatrix*vec4(transformed,1.)).xyz;'
        );
      if (moves) {
        shader.vertexShader =
          frondVertex +
          shader.vertexShader
            .replace(
              '#include <beginnormal_vertex>',
              '#include <beginnormal_vertex>\nmat3 bend=sway();objectNormal=bend*objectNormal;'
            )
            .replace(
              '#include <begin_vertex>',
              '#include <begin_vertex>\ntransformed=_pivot+bend*(transformed-_pivot);'
            );
      }
      shader.fragmentShader =
        medium +
        lanterns +
        (ground ? sunShadow : '') +
        (stone ? 'uniform sampler2D deposits;\n' : '') +
        '\nvarying vec3 sitePoint;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
          vec2 st=(sitePoint.xz-sitePoint.y*sun.xz/sun.y)*.156;
          float eclipse=halo(sitePoint);
          float ripple=causticNet(st)*eclipse;
          float response=max(0.,dot(inverseTransformDirection(normal,viewMatrix),sun));
          // Only the sunlit stone catches the moving caustics.
          vec3 surfaceLight=outgoingLight-totalEmissiveRadiance;
          ${
            ground
              ? `
          vec3 worldN=inverseTransformDirection(normal,viewMatrix);
          float reach=shadow(sitePoint+.019*worldN);
          float sky=.35+.65*smoothstep(.19,.78,texture2D(field,st*.31+drift.yz*.21).r);
          surfaceLight*=vec3(.45,.61,.66)*mix(.57,1.,reach);

          // Skylight reflected off the sand reaches the vertical risers.
          float bounce=(1.-abs(worldN.y))*(1.-deep*.76);
          surfaceLight+=diffuseColor.rgb*vec3(.067,.108,.092)*bounce;
          surfaceLight+=diffuseColor.rgb*vec3(5.41,4.83,2.93)*reach*sky*response*ripple*(1.-deep*.72);
          ${stone ? growth : ''}
          int first=pairStart(sitePoint.z);
          for(int i=0;i<4;i++){
            vec3 toLamp=lamps[first+i]-sitePoint;
            float spill=max(0.,1.-length(toLamp)*.57);
            if(spill>0.)surfaceLight+=vec3(1.,.36,.082)*diffuseColor.rgb*spill*spill*max(0.,dot(worldN,normalize(toLamp)))*2.4*kindle(lamps[first+i].z);
          }`
              : 'surfaceLight+=reflectedLight.directDiffuse*response*ripple*1.36;'
          }
          surfaceLight=rake(sitePoint,inverseTransformDirection(normal,viewMatrix),diffuseColor.rgb,surfaceLight);
          if(procession.x>0.){
            vec3 guide=vec3(.46*sin(procession.y*1.84),.94+.304*procession.z+.27*sin(procession.y*1.9),-procession.z);
            surfaceLight+=vec3(1.,.42,.069)*procession.x*smoothstep(4.,5.5,procession.y)*exp(-2.8*length(sitePoint-guide));
          }
          vec3 delta=sitePoint-cameraPosition;
          // Warm light grazes the inner edges and underside of the eaves.
          float rim=1.-smoothstep(.20,.45,length(sitePoint-lamps[0]));
          surfaceLight+=vec3(1.,.32,.048)*rim*rim*.48*diffuseColor.rgb;
          outgoingLight=haze(surfaceLight*(.35+.65*eclipse)+totalEmissiveRadiance,normalize(delta),length(delta));
          #include <opaque_fragment>
        `
        );
    };
  });
}
