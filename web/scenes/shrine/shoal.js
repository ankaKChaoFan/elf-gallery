import * as T from 'three';
import { depthVertex } from './depth.js';
import { medium } from './water.js';

// One body with a narrow peduncle and forked fin. A school reuses this
// geometry. Each fish follows the tangent to its branch of the current.
export function silverFish(uniforms, random) {
  const geom = new T.InstancedBufferGeometry();
  const verts = [
    0.53, 0, 0, 0.12, 0.125, 0, 0.12, 0, 0.068, 0.12, -0.11, 0, 0.12, 0, -0.068, -0.34, 0, 0, -0.55,
    0.133, 0, -0.47, 0, 0, -0.56, -0.115, 0, -0.1, 0.173, 0, -0.18, 0.028, 0,
  ];
  geom.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  geom.setIndex([
    0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 5, 2, 1, 5, 3, 2, 5, 4, 3, 5, 1, 4, 5, 6, 7, 5, 7, 8, 1, 9, 10,
  ]);
  const count = 224,
    seeds = [];
  for (let i = 0; i < count; i++) seeds.push(random(), random(), random(), random());
  geom.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(seeds), 4));
  geom.instanceCount = count;
  const age = { value: 0 };
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { ...uniforms, age },
    vertexShader:
      depthVertex +
      `
      attribute vec4 seed;
      varying vec3 site,tone;
      uniform float age;
      vec3 path(float t){
        float lane=seed.w<.5?-1.:1.;
        float y=.83+.19*sin(2.1*t+seed.x*31.)+seed.z;
        float z=1.82-1.04*t;
        float split=exp(-.26*(z+3.4)*(z+3.4));
        float x=.87*sin(.81*t)+lane*(.46+2.1*split)+.81*(seed.y-.5);
        // Leave the outer branch beyond the 3-degree posts.
        x=mix(x,lane*(2.78+.64*seed.y),smoothstep(.42,.94,split));
        x+=.10*sin(t*2.6+seed.z*57.)-max(0.,t-9.)*1.84;
        return vec3(x+max(0.,3.14-t)*2.48,y+1.24+.146*t,z);
      }
      void main(){
        float t=age-4.29*seed.x;
        vec3 p=path(t), forward=normalize(path(t+.06)-p);
        vec3 side=normalize(cross(forward,vec3(0.,1.,0.)));
        vec3 up=cross(side,forward);
        float beat=sin(t*14.+seed.w*51.);
        float bank=sin(t*3.+seed.x*5.+seed.y);
        vec3 v=position;
        v.z+=.176*beat*pow(max(0.,.25-v.x),2.);
        v.y+=.37*bank*v.z;
        site=p+(.13+.14*seed.w)*(v.x*forward+v.y*up+v.z*side);
        float glint=pow(max(0.,sin(t*2.64+seed.y+bank*.4)),12.);
        tone=mix(vec3(.028,.098,.133),vec3(.68,.84,.75),(1.-smoothstep(-.09,.13,v.y)))
             +glint*vec3(1.92,1.94,1.68);
        gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
        seaDepth(gl_Position,gl_Position.w);
      }`,
    fragmentShader:
      medium +
      `
      varying vec3 site,tone;
      void main(){
        vec3 d=site-cameraPosition;
        gl_FragColor=vec4(haze(tone*(1.-.68*deep),normalize(d),length(d)),1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geom, mat);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return { mesh, age };
}

export function plankton(uniforms, random) {
  const geometry = new T.BufferGeometry(),
    seeds = [];
  for (let i = 0; i < 2450; i++) seeds.push(random(), random(), random());
  geometry.setAttribute('position', new T.Float32BufferAttribute(seeds, 3));
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader:
      depthVertex +
      `
      uniform vec3 weather;
      uniform float clock;
      varying float brightness;
      void main(){
        float t=clock*.66;
        float seed=position.y*528.;
        float y=position.z;
        float z=2.67-position.x*17.;
        float lane=position.y>.5?1.:-1.;
        float x=lane*(.79+1.25*fract(seed)+.38*sin(1.13*z+t*.36));
        float pulse=sin(z*.85+t+lane*.55);
        float flicker=sin(1.6*t+seed);
        vec3 p=vec3(x+.17*sin(t+seed),.16+.16*pulse+.08*flicker+.81*y*y-.32*min(z+.9,0.),z);
        p.y+=max(0.,sin(seed*2.+z*.75+t*.21))*.73;
        vec4 v=modelViewMatrix*vec4(p,1.);
        brightness=weather.x*(.1+.9*smoothstep(-.14,.97,pulse))*(.19+.81*flicker*flicker)*smoothstep(.51,1.9,-v.z);
        gl_Position=projectionMatrix*v;
        seaDepth(gl_Position,gl_Position.w);
        gl_PointSize=clamp((21.+27.*y)/max(.1,-v.z),2.,19.);
      }`,
    fragmentShader: `
      varying float brightness;
      void main(){
        float r=length(gl_PointCoord-.5);
        vec3 c=vec3(.013,.74,1.)*(exp(-9.*r)+1.27*exp(-320.*r*r));
        gl_FragColor=vec4(c,brightness*(1.-smoothstep(.27,.5,r)));
        #include <colorspace_fragment>
      }`,
  });
  const cloud = new T.Points(geometry, mat);
  cloud.frustumCulled = false;
  cloud.visible = false;
  return cloud;
}

// A few sparks lag behind the guide as it leaves the unlit side path.
export function embers(uniforms, random) {
  const geometry = new T.BufferGeometry(),
    seeds = [];
  for (let i = 0; i < 106; i++) seeds.push(i / 106, random(), random());
  geometry.setAttribute('position', new T.Float32BufferAttribute(seeds, 3));
  const mat = new T.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader:
      depthVertex +
      `
      uniform vec4 procession;
      varying float energy;
      void main(){
        float lag=position.x;
        float t=procession.y-1.64*lag;
        float progress=smoothstep(2.62,5.48,t);
        float z=clamp((t-5.)*1.52,0.,29.);
        vec3 p=vec3(.46*sin(t*1.84),.94+.304*z,-z);
        p.y+=.27*sin(t*1.9)+.52*smoothstep(24.,29.,z);
        p=mix(vec3(-4.42,.746,-4.14),p,progress);
        p.y+=1.94*sin(progress*3.14159);
        p+=vec3(sin(t*2.+32.*position.y),position.z-.39,cos(t*2.+82.*position.z))*.38*lag;
        vec4 v=modelViewMatrix*vec4(p,1.);
        energy=procession.x*(1.-lag)*(.65+.34*cos(t*5.+64.*position.z));
        gl_PointSize=clamp((lag<.04?113.:19.)/max(.1,-v.z),2.,48.);
        gl_Position=projectionMatrix*v;
        seaDepth(gl_Position,gl_Position.w);
      }`,
    fragmentShader: `
      varying float energy;
      void main(){
        float r=length(gl_PointCoord-.5);
        gl_FragColor=vec4(vec3(1.,.43,.068)*(2.*exp(-11.*r)+.12),energy*(1.-smoothstep(.21,.5,r)));
        #include <colorspace_fragment>
      }`,
  });
  const sparks = new T.Points(geometry, mat);
  sparks.frustumCulled = false;
  return sparks;
}
