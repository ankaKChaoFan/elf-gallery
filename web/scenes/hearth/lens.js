import * as T from 'three';

// Diffuse light at three scales before the two views are interleaved.
// The working colour buffer holds the camera response, in display space.
export function lens(renderer) {
  const image = new T.WebGLRenderTarget(1, 1);
  const mips = [4, 12, 36].map(() => new T.WebGLRenderTarget(1, 1, { depthBuffer: false }));
  const camera = new T.Camera(),
    tri = new T.BufferGeometry();
  tri.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const uniforms = {
    source: { value: null },
    pixel: { value: new T.Vector2() },
    extract: { value: 1 },
    nearLight: { value: mips[0].texture },
    middle: { value: mips[1].texture },
    farLight: { value: mips[2].texture },
  };
  function pass(body) {
    const mesh = new T.Mesh(
      tri,
      new T.ShaderMaterial({
        uniforms,
        depthTest: false,
        depthWrite: false,
        vertexShader: `varying vec2 uv0;
        void main(){uv0=position.xy*.5+.5;gl_Position=vec4(position,1.);}`,
        fragmentShader:
          `
        varying vec2 uv0;
        uniform sampler2D source,nearLight,middle,farLight;
        uniform vec2 pixel;
        uniform float extract;
        void main(){` +
          body +
          '}',
      })
    );
    mesh.frustumCulled = false;
    return (target) => {
      renderer.setRenderTarget(target);
      renderer.render(mesh, camera);
    };
  }
  const spread = pass(`
    vec3 c=vec3(0.);
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)
      c+=texture2D(source,uv0+pixel*vec2(float(x),float(y))).rgb;
    c/=9.;
    c*=mix(1.,smoothstep(.39,.98,c.r),extract);
    gl_FragColor=vec4(c,1.);
  `);
  const compose = pass(`
    vec3 c=texture2D(source,uv0).rgb;
    vec3 fog=.13*texture2D(nearLight,uv0).rgb+.25*texture2D(middle,uv0).rgb+.47*texture2D(farLight,uv0).rgb;
    c=mix(c,texture2D(nearLight,uv0).rgb,.16*smoothstep(.6,1.,c.r));
    c+=vec3(1.,.53,.18)*fog*(1.-c);
    c.g*=.91+.086*smoothstep(.70,.99,c.g);
    c.b+=.34*pow(c.g,4.);
    vec2 q=uv0-.5;
    c*=1.-.39*dot(q,q);
    gl_FragColor=vec4(c,1.);
  `);
  return {
    needsDepth: false,
    linearOutput: false,
    render(world, eye, dest) {
      const w = dest?.width ?? renderer.domElement.width,
        h = dest?.height ?? renderer.domElement.height;
      image.setSize(w, h);
      renderer.setRenderTarget(image);
      renderer.render(world, eye);
      let src = image;
      for (let i = 0; i < 3; i++) {
        const d = [4, 12, 36][i];
        mips[i].setSize(Math.ceil(w / d), Math.ceil(h / d));
        uniforms.source.value = src.texture;
        uniforms.extract.value = Number(i === 0);
        uniforms.pixel.value.set(1.46 / src.width, 1.46 / src.height);
        spread(mips[i]);
        src = mips[i];
      }
      uniforms.source.value = image.texture;
      compose(dest);
    },
  };
}
