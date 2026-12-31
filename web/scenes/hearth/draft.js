import * as T from 'three';

// Three vertical sections of the firebox share one atlas. All transport is
// in metres and seconds. Heat is carried forward between frames and eyes.
export const width = 0.72,
  height = 1.2;
const w = 192,
  h = 320,
  step = 1 / 60;

// A periodic stream function with analytic derivatives. Its perpendicular
// gradient rolls the gas without pushing it into piles at random sinks.
function eddies() {
  const n = 32,
    scale = 8,
    size = n * scale;
  let seed = 930421;
  const field = Float32Array.from(
    { length: n * n },
    () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296 - 0.5
  );
  const at = (x, y) => field[(x % n) + n * (y % n)];
  const data = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = Math.floor(i / scale),
        y = Math.floor(j / scale);
      const u = i / scale - x,
        v = j / scale - y;
      const a = at(x, y),
        b = at(x + 1, y),
        c = at(x, y + 1),
        d = at(x + 1, y + 1);
      const s = u * u * (3 - 2 * u),
        t = v * v * (3 - 2 * v),
        m = a - b - c + d;
      const offset = (i + j * size) * 4;
      data[offset] = 128 + 84 * 6 * v * (1 - v) * (c - a + m * s);
      data[offset + 1] = 128 - 84 * 6 * u * (1 - u) * (b - a + m * t);
      data[offset + 2] = 128 + 254 * (a + (b - a) * s + (c - a) * t + m * s * t);
      data[offset + 3] = 255;
    }
  const map = new T.DataTexture(data, size, size);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.minFilter = map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}
export function draft(renderer, glow) {
  function buffer() {
    return new T.WebGLRenderTarget(3 * w, h, { depthBuffer: false });
  }
  let last = buffer(),
    next = buffer();
  const field = { value: null },
    previous = { value: null },
    fraction = { value: 0 };
  const time = { value: 0 },
    flow = { value: eddies() };
  const tri = new T.BufferGeometry();
  tri.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const camera = new T.Camera();
  const transport = new T.Mesh(
    tri,
    new T.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { field, time, flow, glow },
      vertexShader: 'void main(){gl_Position=vec4(position,1.);}',
      fragmentShader: `
      uniform sampler2D field,flow;
      uniform float time;
      uniform vec4 glow;
      const vec2 box=vec2(${width},${height});
      const float dt=1./60.;
      vec3 swirl(vec2 st){
        return texture2D(flow,st/32.).rgb-.5;
      }
      float plume(float x,float r){
        return 1.-smoothstep(.12*r,r,abs(x));
      }
      vec2 wind(vec2 p, float layer){
        float lift=smoothstep(.09,.64,p.y);
        vec2 drift=vec2(.4,1.35)*layer;
        vec2 a=swirl((p-vec2(.113,.73)*time)*vec2(6.3,3.5)+drift).xy;
        vec2 b=swirl((p-vec2(-.146,.86)*time)*vec2(11.6,5.8)-drift).xy;
        vec2 c=swirl((p-vec2(.072,1.04)*time)*vec2(24.,11.4)+drift).xy;
        vec2 d=swirl((p-vec2(-.08,1.13)*time)*vec2(49.,21.7)-drift).xy;
        vec2 roll=vec2(.98,.96)*(1.29*a+.94*b+.67*c+.37*d);
        float core=plume(p.x,.31);
        float draw=.86+lift*(.29+.31*core)-.31*abs(p.x)+.065*core;
        draw+=.15*swirl(vec2(time*2.73+layer,p.x*6.)).z;
        return vec2(-p.x*(.32+lift*.88)+.087*sin(4.3*time-p.y*5.),draw)
          +(.71+.43*lift)*roll;
      }
      void main(){
        vec2 uv=gl_FragCoord.xy/vec2(${w}.,${h}.);
        float layer=floor(uv.x);
        vec2 p=box*(fract(uv)-vec2(.5,0.));
        float x=p.x,y=p.y;
        // Backtrace with midpoint integration, clamping inside this slice.
        vec2 v=wind(p-wind(p,layer)*(.5*dt),layer);
        vec2 q=(p-dt*v)/box+vec2(.5,0.);
        vec2 old=texture2D(field,(clamp(q,.004,.996)+vec2(layer,0.))/vec2(3.,1.)).rg;
        float released=0.,radiance=0.;
        float cool=layer<.5?1.73:layer<1.5?1.60:2.23;
        if(y<.47){
          float band=layer*6.73;
          float f=swirl(vec2(x*14.+band,time*4.7)).z;
          float g=swirl(vec2(x*28.-band,time*8.3)).z;
          float pocket=smoothstep(-.24,.24,f+.77*g);
          float jet=swirl(vec2(x*40.-band,time*5.3)).z;
          float fuel,base;
          if(layer<.5){
            // Gases escaping along the back split.
            base=.323+.21*x;
            fuel=.62*plume(x,.27)+.58*plume(x-.074*sin(time*2.8),.149);
            fuel*=.75+.26*glow.x;
          }else if(layer<1.5){
            base=.125+.01*sin(10.*x)+.13*plume(x,.189);
            fuel=1.06*plume(x+.206,.139)+.91*plume(x-.211,.118)+.69*plume(x,.162);
            fuel*=.74+.27*mix(glow.y,glow.z,smoothstep(-.15,.15,x));
          }else{
            base=.06+.085*plume(x-.117,.143);
            float burst=smoothstep(-.27,.16,swirl(vec2(7.17,time*1.92)).z);
            float front=x+.067+.039*sin(3.87*time);
            fuel=.54*plume(x+.208,.174)+(.27+.77*burst)*plume(front,.083)
                +(.99-.35*burst)*plume(x-.104,.109)+.70*plume(x-.232,.071);
          }
          released=plume(y-base-.018*g,.054)*fuel*(.40+.59*pocket+.62*jet);
          radiance=released*(.60+.77*jet+.43*g);
        }
        cool+=smoothstep(.77,1.17,y)*3.74+.12*(1.-plume(x,.34));
        float gas=max(old.r-dt*cool,released);
        float heat=max(old.g-dt*cool*.88,radiance);
        vec2 edge=smoothstep(vec2(.0),vec2(.039,.032),box*.5-abs(p-vec2(0.,box.y*.5)));
        gl_FragColor=vec4(vec2(gas,heat)*edge.x*edge.y,v*.25+.5);
      }`,
    })
  );
  transport.frustumCulled = false;
  // Drive fuel release and reflected light from the same pulse, independent
  // of how many transport steps fall within a display frame.
  function flicker(t) {
    const pulse = (k) =>
      1 +
      0.113 * Math.sin(t * 6.5 + k) +
      0.065 * Math.sin(t * 12.65 - 1.7 * k) +
      0.055 * Math.sin(t * 19.4 + k) +
      0.091 * Math.sin(t * 3.11 + 0.61 * k);
    const draw = 1 + 0.144 * Math.sin(t * 0.461 + Math.sin(t * 0.226));
    glow.value.set(draw * pulse(2), draw * pulse(4), draw * pulse(8), 0.93 + 0.12 * Math.sin(t * 2.8));
  }
  const warmup = 54;
  let tick;
  function advance(t) {
    const goal = Math.floor(t / step);
    // Skip stale work after a stall. No accumulation when paused or when
    // rendering the second eye.
    if (tick === undefined) tick = goal - warmup;
    else tick = Math.max(tick, goal - 5);
    if (tick < goal) {
      const dest = renderer.getRenderTarget();
      if (!field.value) {
        renderer.setRenderTarget(last);
        renderer.clear();
      }
      while (tick < goal) {
        time.value = (++tick + warmup) * step;
        flicker(tick * step);
        field.value = last.texture;
        renderer.setRenderTarget(next);
        renderer.render(transport, camera);
        [last, next] = [next, last];
      }
      renderer.setRenderTarget(dest);
      field.value = last.texture;
      previous.value = next.texture;
    }
    flicker(t);
    fraction.value = t / step - goal;
  }
  return { advance, uniforms: { field, previous, fraction } };
}
