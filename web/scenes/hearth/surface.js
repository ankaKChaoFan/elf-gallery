import * as T from 'three';

// All light and geometry positions use metres. The RGB output below is
// exposed for the flame pass, which adds light before the lens diffusion.
const light = `
uniform sampler2D stone,grain;
uniform vec4 glow;
uniform float clock;
varying vec3 p,N,mask;
varying vec2 st;
vec3 bump(vec3 n, vec2 q, vec2 slope,float amount){
  vec3 a=dFdx(p),b=dFdy(p);
  vec2 s=dFdx(q),t=dFdy(q);
  vec3 x=cross(b,n),y=cross(n,a);
  vec3 u=x*s.x+y*t.x, v=x*s.y+y*t.y;
  return normalize(n+amount*(u*slope.x+v*slope.y)*inversesqrt(1.e-22+max(dot(u,u),dot(v,v))));
}
float source(vec3 n,vec3 pos,float radi){
  vec3 d=pos-p;
  float d2=dot(d,d);
  return (.08+.92*max(0.,dot(d,n)*inversesqrt(d2+.0006)))*radi/(radi+d2);
}
vec3 hot(float h){
  return vec3(1.74,.316,.021)*h*vec3(1.,h,h*h)+vec3(.0,.138,.031)*pow(h,4.);
}
void main(){
  vec3 n=normalize(N);
  vec2 chart=vec2(p.x+.48*p.z,p.y+.59*p.z)*1.43;
  #ifdef ASH
    vec3 facet=normalize(cross(dFdx(p),dFdy(p)));
    n=normalize(mix(n,facet,.61));
    vec3 axis=abs(facet);
    chart=(axis.y>max(axis.x,axis.z)?p.xz:axis.x>axis.z?p.zy:p.xy)*1.53;
  #endif
  vec4 soot=texture2D(stone,chart);
  vec4 grit=texture2D(stone,chart*4.73);
  float coal=soot.g*.68+grit.g*.32;
  float pulse=.91+.22*sin(2.35*clock+11.*p.z-14.*p.x+4.*coal)+.08*glow.x;
  vec3 fire=vec3(0.), body=vec3(1.);
  float spec=.0,ambient=1.;
`;
const materials = {
  Char: `
    vec4 b=texture2D(grain,st);
    n=bump(n,st,2.*b.ba-1.,1.25);
    float bark=pow(max(0.,b.r),1.38);
    float wood=mask.r;
    float edge=smoothstep(.67,.9,mask.g);
    float baked=smoothstep(.12,.95,mask.g);
    float ash=smoothstep(.50,.85,coal+.22*b.r+.15*baked-.16*edge);
    body=vec3(.202,.157,.136)*(.14+bark*1.23)*(.42+1.06*grit.r);
    body+=vec3(.252,.234,.218)*ash*bark*(.42+grit.g);
    float threads=texture2D(stone,st*vec2(.4,6.)).r;
    body*=mix(.43,1.57,threads);
    body=mix(body,vec3(.56,.331,.163)*(.15+1.24*threads)*(.35+.88*b.r),wood);
    float under=1.-smoothstep(-.86,.30,N.y);
    float fuel=clamp(under*1.23+.43*baked+.83*(coal-.5)+.18-.97*wood,0.,1.);
    float flame=smoothstep(.38,1.,fuel)*(.042+.66*b.g*b.g+.10*ash);
    flame+=smoothstep(.8,1.,fuel)*.24*smoothstep(.58,.84,grit.g);
    float coalBed=(1.-smoothstep(.057,.13,p.y))*smoothstep(.80,.97,mask.g);
    flame+=coalBed*(.042+.64*b.g+.24*smoothstep(.44,.84,grit.g));
    fire=hot(flame*pulse);
    spec=.30*bark*(1.-wood*.78);
  `,
  Heart: `
    vec4 g=texture2D(grain,st);
    n=bump(n,st,2.*g.ba-1.,.85);
    float rim=smoothstep(.68,.99,mask.r+.088*(soot.g-.5));
    float burn=smoothstep(.51,1.,mask.g+.081*coal);
    float shade=(1.-.84*rim)*(1.-.84*burn)*(1.-g.g);
    body=vec3(.86,.525,.287)*pow(g.r,1.28)*shade*(.63+.74*grit.r);
    body+=vec3(.015,.009,.006)*(1.-g.g);
    fire=hot(pulse*rim*burn*(.07+.74*g.g)*(.39+.73*coal));
  `,
  Bed: `
    n=bump(n,chart,2.*soot.ba-1.,1.5);
    float band=1.-smoothstep(.125,.237,p.z+.07*(coal-.5));
    float heat=band*smoothstep(.20,.74,.48*soot.r+.52*grit.g+.14);
    body=vec3(.43,.37,.34)*pow(grit.r,1.5)*(1.2-.93*band);
    fire=hot(heat*.89*pulse);
  `,
  Cinder: `
    n=bump(n,chart,2.*grit.ba-1.,1.52);
    float bed=1.-smoothstep(.13,.25,p.z+.075*(soot.g-.5));
    float ash=smoothstep(.08,.70,mask.r+.39*coal-.45*bed);
    float cooling=smoothstep(.06,.97,mask.g+.27*(coal-.5));
    float ember=bed*cooling*(.08+.67*grit.g+.24*soot.r);
    body=vec3(.65,.61,.56)*(.049+1.1*ash)*pow(grit.r,1.65)*2.26;
    fire=hot(ember*pulse);
  `,
  Firebrick: `
    n=bump(n,chart,2.*soot.ba-1.,.96);
    float wall=soot.r*.81+.53*grit.r-.13;
    float black=smoothstep(.39,1.32,p.y+.27*coal);
    body=vec3(.46,.254,.142)*pow(max(0.,wall),1.72)*(.47+.7*soot.g)*(1.-.87*black);
    ambient=.4;
    body*=1.31+.37*abs(n.x);
    spec=.045;
  `,
  Iron: `
    n=bump(n,chart,2.*soot.ba-1.,.49);
    body=vec3(.044,.039,.036)*(.34+soot.r)*(.16+grit.r);
    spec=.055;
    ambient=.49;
  `,
};
const finish = `
  float top=source(n,vec3(.0,.58,-.075),.062)*glow.x;
  float left=source(n,vec3(-.214,.258,.023),.024)*glow.y;
  float right=source(n,vec3(.21,.301,.02),.027)*glow.z;
  float bedLight=source(n,vec3(.0,.086,.123),.026)*glow.w;
  float fill=max(0.,dot(n,normalize(vec3(-.32,.70,.74))));
  vec3 illumination=vec3(.76,.73,.79)*(.34+.94*fill)*ambient;
  illumination+=vec3(1.86,1.034,.469)*top+vec3(2.06,.91,.32)*(left+right)
      +vec3(2.53,.61,.127)*bedLight;
  vec3 V=normalize(cameraPosition-p);
  float reflection=pow(max(0.,dot(n,normalize(V+normalize(vec3(.025,.60,.081)-p)))),12.);
  float front=source(n,vec3(-.036,.207,.244),.018)*glow.y;
  illumination+=vec3(1.52,.863,.436)*front;
  float ao=.15+.85*mask.b;
  vec3 c=ao*(body*illumination+spec*reflection*vec3(.96,.75,.52)*glow.x)+fire*(.74+.26*ao);
  gl_FragColor=vec4(c,1.);
}`;
export function surface(name, uniforms) {
  const mapped = name === 'Heart' || name === 'Char';
  return new T.ShaderMaterial({
    uniforms: { ...uniforms, grain: mapped ? uniforms[name] : uniforms.stone },
    vertexColors: mapped || name === 'Cinder' || name === 'Bed',
    defines: name === 'Cinder' || name === 'Bed' ? { ASH: 1 } : {},
    vertexShader: `
      varying vec3 p,N,mask;
      varying vec2 st;
      void main(){
        p=(modelMatrix*vec4(position,1.)).xyz;
        N=mat3(modelMatrix)*normal;
        st=uv;
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          mask=color.rgb;
        #else
          mask=vec3(0.,0.,1.);
        #endif
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: light + materials[name] + finish,
  });
}
