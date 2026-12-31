import * as T from 'three';
import { draft, width, height } from './draft.js';

export function fire(renderer, world, { clock, glow }) {
  const gas = draft(renderer, glow);
  const section = new T.PlaneGeometry(width, height, 32, 44);
  const sheet = new T.InstancedBufferGeometry().copy(section);
  sheet.instanceCount = 3;
  const flame = new T.Mesh(
    sheet,
    new T.ShaderMaterial({
      uniforms: { ...gas.uniforms, clock },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: `
      varying vec2 st;
      uniform float clock;
      void main(){
        float layer=float(gl_InstanceID);
        vec3 p=position;
        p.y+=${height}*.5;
        p.z=-.217+.181*layer+.023*sin(p.x*23.+p.y*4.+layer)
            +.023*sin(17.*p.y-6.*clock+layer)*smoothstep(.18,.54,p.y);
        // Bring the flame in the front gap around the diagonal log,
        // keeping it behind the exposed end of the split.
        if(layer>1.5){
          float front=1.-smoothstep(.05,.155,abs(p.x+.047));
          p.z+=.046*front*smoothstep(.053,.121,p.y)*(1.-smoothstep(.34,.56,p.y));
        }
        st=vec2((uv.x+layer)/3.,uv.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
      fragmentShader: `
      uniform sampler2D field,previous;
      uniform float fraction;
      varying vec2 st;
      void main(){
        vec4 sampleGas=mix(texture2D(previous,st),texture2D(field,st),fraction);
        if(sampleGas.r==0. && sampleGas.g==0.){
          gl_FragColor=vec4(0.);
          return;
        }
        // Soften both time samples along the local flow. Interpolate the
        // same way at any refresh rate, including across a tick boundary.
        vec2 v=sampleGas.ba-.5;
        vec2 stretch=v*vec2(.007,.012);
        vec2 trail=mix(texture2D(previous,st-stretch).rg,texture2D(field,st-stretch).rg,fraction);
        vec2 hot=mix(sampleGas.rg,trail,.38);
        float gas=hot.r;
        float warmth=hot.g;
        float fuel=gas+.07*warmth;
        vec2 dx=vec2(.0034,0.);
        vec2 steep=vec2(texture2D(previous,st+dx).r-texture2D(previous,st-dx).r,
                        texture2D(field,st+dx).r-texture2D(field,st-dx).r);
        float span=mix(abs(steep.x),abs(steep.y),fraction)*66.;
        float fold=smoothstep(3.,27.,span);
        float edge=smoothstep(.006,.117,fuel);
        float peak=smoothstep(.08,.66,fuel);
        float rim=smoothstep(.04,.20,gas)*(1.-smoothstep(.20,.44,gas));
        float light=smoothstep(.04,.69,warmth);
        float energy=edge*(.17+.26*peak+.36*light+.49*fold+.132*rim);
        float temp=smoothstep(.08,.81,gas*.52+warmth*.55+.24*fold);
        vec3 c=mix(vec3(1.22,.258,.016),vec3(1.09,.873,.236),temp);
        c.g+=.054*rim;
        energy*=1.-.28*smoothstep(.66,.69,st.x);
        energy*=1.-.39*smoothstep(.229,.33,abs(fract(3.*st.x)-.5)*.72);
        energy*=1.-.48*smoothstep(.68,.91,st.y);
        gl_FragColor=vec4(c*energy,min(energy*.44,.66));
      }`,
    })
  );
  flame.frustumCulled = false;
  world.add(flame);
  let state = 426;
  const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  const geometry = new T.BufferGeometry();
  geometry.setAttribute(
    'position',
    new T.Float32BufferAttribute(Array.from({ length: 64 * 3 }, rand), 3)
  );
  const sparks = new T.Points(
    geometry,
    new T.ShaderMaterial({
      uniforms: { clock },
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `
      uniform float clock;
      varying float power;
      void main(){
        float id=position.x;
        float tick=clock*(.096+.074*position.z)+id*39.;
        float h=fract(tick);
        float phase=floor(tick)+id*45.;
        float rise=h*5.;
        float gust=.5+.5*sin(clock*1.31+1.8*sin(clock*.86));
        power=smoothstep(.39,.85,fract(phase*.737))*(.35+gust*1.33)*smoothstep(0.,.19,rise)*(1.-smoothstep(.42,1.,rise));
        vec3 p=vec3(.442*(position.y-.5)+.031*sin(phase+rise*6.),.182+rise*(.38+.68*position.z),.132+.09*sin(phase+rise));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        gl_PointSize=clamp(1.6+3.3*id,1.,6.);
      }`,
      fragmentShader: `
      varying float power;
      void main(){
        vec2 p=gl_PointCoord-.5;
        gl_FragColor=vec4(1.,.48,.084,power*exp(-dot(p*p,vec2(24.,9.))));
      }`,
    })
  );
  sparks.frustumCulled = false;
  world.add(sparks);
  return gas.advance;
}
