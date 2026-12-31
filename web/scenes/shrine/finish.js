import * as T from 'three';

// One scratch set, reused sequentially. Never filter the interleaved panel.
export function createFinish(renderer, enabled) {
  const color = new T.WebGLRenderTarget(1, 1, { colorSpace: T.SRGBColorSpace });
  const bright = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const soft = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const uniforms = {
    source: { value: color.texture },
    bright: { value: bright.texture },
    soft: { value: soft.texture },
    pixel: { value: new T.Vector2() },
  };
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const camera = new T.Camera();
  function pass(body) {
    const mesh = new T.Mesh(
      geometry,
      new T.ShaderMaterial({
        uniforms,
        depthTest: false,
        depthWrite: false,
        vertexShader: `varying vec2 coord;
        void main(){coord=position.xy*.5+.5;gl_Position=vec4(position,1.);}`,
        fragmentShader:
          `varying vec2 coord;
        uniform sampler2D source,bright,soft;
        uniform vec2 pixel;
        vec3 blur(sampler2D tex,vec2 scale){
          vec3 c=texture2D(tex,coord).rgb*.25;
          c+=.125*(texture2D(tex,coord+scale).rgb+texture2D(tex,coord-scale).rgb+
            texture2D(tex,coord+vec2(scale.x,-scale.y)).rgb+texture2D(tex,coord+vec2(-scale.x,scale.y)).rgb);
          return c+.0625*(texture2D(tex,coord+vec2(2.*scale.x,0.)).rgb+
            texture2D(tex,coord-vec2(2.*scale.x,0.)).rgb+texture2D(tex,coord+vec2(0.,2.*scale.y)).rgb+
            texture2D(tex,coord-vec2(0.,2.*scale.y)).rgb);
        }
        void main(){` +
          body +
          '\n}',
      })
    );
    mesh.frustumCulled = false;
    return (target) => {
      renderer.setRenderTarget(target);
      renderer.render(mesh, camera);
    };
  }
  const extract = pass(`
    vec3 c=blur(source,pixel*1.24);
    float peak=max(c.r,max(c.g,c.b));
    gl_FragColor=vec4(c*smoothstep(.36,.91,peak),1.);`);
  const diffuse = pass('gl_FragColor=vec4(blur(bright,pixel*6.2),1.);');
  const composite = pass(`
    vec3 c=texture2D(source,coord).rgb;
    vec3 glow=blur(soft,pixel*10.);
    vec2 q=coord-vec2(.5,.54);
    float edge=smoothstep(.058,.48,dot(q,q));
    float luma=dot(c,vec3(.2126,.7152,.0722));
    vec3 grade=mix(vec3(.84,.963,1.078),vec3(1.066,1.018,.934),smoothstep(.038,.67,luma));
    c*=grade*(1.-.285*edge);
    c+=glow*(.34+.11*edge)*(1.-min(c,vec3(1.)));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  `);
  return {
    // A full-screen composite covers every pixel without testing depth.
    get needsDepth() {
      return !enabled;
    },
    toggle() {
      enabled = !enabled;
      if (!enabled) for (const target of [color, bright, soft]) target.dispose();
    },
    render(world, eye, destination) {
      const w = destination?.width ?? renderer.domElement.width;
      const h = destination?.height ?? renderer.domElement.height;
      if (!enabled) {
        renderer.setRenderTarget(destination);
        renderer.render(world, eye);
        return;
      }
      const samples = !destination && h <= 1200 ? 2 : 0;
      if (samples !== color.samples) {
        color.dispose();
        color.samples = samples;
      }
      color.setSize(w, h);
      bright.setSize(Math.ceil(w / 4), Math.ceil(h / 4));
      soft.setSize(Math.ceil(w / 8), Math.ceil(h / 8));
      uniforms.pixel.value.set(1 / w, 1 / h);
      renderer.setRenderTarget(color);
      renderer.render(world, eye);
      extract(bright);
      diffuse(soft);
      composite(destination);
    },
  };
}
