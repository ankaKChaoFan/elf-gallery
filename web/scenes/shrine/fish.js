import { depthVertex } from './depth.js';
import * as T from 'three';
import { medium } from './water.js';

// One loose school, built around elliptical sections of a fusiform body.
// Local +X points toward the snout. Only the peduncle and fork sweep widely.
export function fishPass(uniforms) {
  const verts = [],
    indices = [],
    colors = [];
  function vertex(x, y, z, color) {
    colors.push(...color);
    return verts.push(x, y, z) / 3 - 1;
  }
  const profile = [
    [-0.3, 0.021, 0.016],
    [-0.19, 0.058, 0.036],
    [-0.03, 0.112, 0.059],
    [0.13, 0.127, 0.071],
    [0.26, 0.102, 0.062],
    [0.365, 0.067, 0.046],
    [0.434, 0.018, 0.014],
  ];
  for (const [j, [x, h, w]] of profile.entries()) {
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4,
        c = Math.cos(a);
      const tone = 0.49 - 0.31 * c + 0.23 * (k === 2 || k === 6);
      const i = vertex(x, c * h, Math.sin(a) * w, [0.125 * tone, 0.245 * tone, 0.232 * tone]);
      if (j) {
        const n = j * 8 + ((k + 1) % 8);
        indices.push(i - 8, n - 8, i, n - 8, n, i);
      }
    }
  }
  for (let i = 1; i < 7; i++) indices.push(0, i + 1, i, 48, 48 + i, 49 + i);
  function fin(points) {
    const ids = points.map((p) => vertex(...p, [0.035, 0.078, 0.064]));
    for (let i = 2; i < ids.length; i++) indices.push(ids[0], ids[i - 1], ids[i]);
  }
  fin([
    [-0.255, 0, 0],
    [-0.317, 0.03, 0],
    [-0.535, 0.168, 0],
    [-0.435, 0.027, 0],
    [-0.439, -0.022, 0],
    [-0.53, -0.14, 0],
    [-0.321, -0.027, 0],
  ]);
  fin([
    [0.19, 0.09, 0],
    [0.034, 0.194, 0],
    [-0.107, 0.117, 0],
    [-0.164, 0.048, 0],
  ]);
  fin([
    [0.027, -0.093, 0],
    [-0.13, -0.129, 0],
    [-0.19, -0.048, 0],
  ]);
  for (const s of [-1, 1]) {
    fin([
      [0.19, 0.006, s * 0.058],
      [0.021, -0.051, s * 0.128],
      [0.116, -0.049, s * 0.064],
    ]);
  }
  const geometry = new T.InstancedBufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.instanceCount = 3;
  // Lag, depth offset, vertical separation, body length in metres.
  geometry.setAttribute(
    'school',
    new T.InstancedBufferAttribute(
      new Float32Array([0, 0, 0, 0.49, 0.96, -0.52, 0.22, 0.35, 1.59, 0.28, -0.19, 0.39]),
      4
    )
  );
  const mat = new T.ShaderMaterial({
    uniforms: { ...uniforms, age: { value: 0 } },
    side: T.DoubleSide,
    vertexColors: true,
    transparent: true,
    forceSinglePass: true,
    vertexShader:
      depthVertex +
      `
      attribute vec4 school;
      uniform float age;
      varying vec3 site,scaleColor;
      void main(){
        float t=age-school.x;
        float beat=t*9.2-1.46*sin(1.1*t)+school.y*4.;
        vec3 p=position;
        float flex=pow(.475-p.x,2.);
        p.z+=.126*flex*sin(beat+p.x*5.);
        p.x+=.026*flex*flex;
        site=vec3(-5.6+.94*t,4.05+school.z+.133*sin(.89*t+school.x),
           -6.61+school.y+.48*sin(.58*t)+.19*t)+school.w*p;
        scaleColor=color*(.56+.64*max(0.,normal.y));
        gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
        seaDepth(gl_Position,gl_Position.w);
      }`,
    fragmentShader:
      medium +
      `
      varying vec3 site,scaleColor;
      uniform float age;
      void main(){
        vec3 d=site-cameraPosition;
        float alpha=smoothstep(0.,1.7,age)*(1.-smoothstep(11.3,14.,age));
        gl_FragColor=vec4(haze(scaleColor*(1.-.6*deep),normalize(d),length(d)),alpha);
        #include <colorspace_fragment>
      }`,
  });
  const fish = new T.Mesh(geometry, mat);
  fish.frustumCulled = false;
  fish.renderOrder = 1;
  return fish;
}
