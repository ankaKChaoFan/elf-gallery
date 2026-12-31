import { depthVertex } from './depth.js';
import * as T from 'three';
import { medium } from './water.js';

// Each station is a vertical chord through a ray swimming along local +Z.
// Vary camber, span and thickness separately to keep a thin trailing edge.
function rayBody() {
  const pos = [],
    faces = [];
  function skin(rows, n, point) {
    const base = pos.length / 3;
    rows.forEach((row, j) => {
      for (let i = 0; i < n; i++) {
        const a = (i * 2 * Math.PI) / n;
        pos.push(...point(row, Math.cos(a), Math.sin(a)));
        if (j) {
          const v = base + j * n + i,
            b = base + j * n + ((i + 1) % n);
          faces.push(v - n, b - n, v, b - n, b, v);
        }
      }
    });
  }
  const half = [
    [0, 1.2, -1.31, 0.31],
    [0.23, 1.23, -1.24, 0.3],
    [0.41, 1.17, -1.17, 0.255],
    [0.55, 1.12, -1.07, 0.19],
    [0.68, 0.971, -0.97, 0.155],
    [0.84, 0.814, -0.87, 0.12],
    [1.14, 0.635, -0.73, 0.098],
    [1.52, 0.424, -0.627, 0.084],
    [1.93, 0.202, -0.576, 0.062],
    [2.3, -0.048, -0.58, 0.043],
    [2.63, -0.304, -0.61, 0.029],
    [2.89, -0.541, -0.67, 0.019],
    [2.96, -0.67, -0.68, 0.005],
  ];
  skin(
    [
      ...half
        .slice(1)
        .reverse()
        .map(([x, ...r]) => [-x, ...r]),
      ...half,
    ],
    16,
    ([x, front, back, r], c, s) => [
      x,
      r * s * (1 + 0.39 * c) + 0.037 * c,
      back + (front - back) * (0.5 + 0.5 * c),
    ]
  );
  for (const sign of [-1, 1]) {
    skin(
      [
        [0.446, 0.84, 0.17, 0.152],
        [0.477, 1.12, 0.143, 0.114],
        [0.48, 1.31, 0.112, 0.091],
        [0.443, 1.46, 0.085, 0.062],
        [0.396, 1.565, 0.037, 0.033],
        [0.379, 1.582, 0.008, 0.006],
      ],
      8,
      ([x, z, w, h], c, s) => [sign * x + c * w, s * h - 0.162 * (z - 1.12), z]
    );
  }
  skin(
    Array.from({ length: 20 }, (_, i) => i / 19),
    6,
    (t, c, s) => [c * (0.066 - 0.062 * t), s * (0.055 - 0.052 * t) + 0.071 - 0.098 * t, -1.04 - 2.76 * t]
  );
  const body = new T.BufferGeometry();
  body.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  body.setIndex(faces);
  return body;
}

export function passage(world, uniforms) {
  const age = { value: 0 };
  const animal = new T.Mesh(
    rayBody(),
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { ...uniforms, age },
      vertexShader:
        depthVertex +
        `
      varying vec3 site,skin;
      uniform float age;
      void main(){
        skin=position;
        vec3 p=position;
        float t=age, s=abs(p.x)/2.96;
        float phase=t*1.24-1.82*s+.49*p.z;
        p.y+=s*s*(1.39*sin(phase)+.19*sin(2.*phase+.42));
        p.x*=1.-.21*s*s*pow(sin(phase),2.);
        float tail=max(0.,-p.z-1.09);
        p.x+=tail*.17*sin(t*1.14-tail*1.56);
        p.y+=tail*.049*sin(t*1.2-tail);
        site=(modelMatrix*vec4(p,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(site,1.);
        seaDepth(gl_Position,gl_Position.w);
      }`,
      fragmentShader:
        medium +
        `
      varying vec3 site,skin;
      void main(){
        vec3 ray=site-cameraPosition;
        vec3 n=normalize(cross(dFdx(site),dFdy(site)));
        float x=abs(skin.x);
        float margin=1.-smoothstep(.41,.93,length(vec2(x*.54,skin.z-.17)));
        float belly=smoothstep(.08,.68,-n.y)*margin;
        float gills=(1.-smoothstep(.018,.042,abs(fract((skin.z+.17-.52*x*x)*8.)-.5)*.125))
            *smoothstep(.14,.21,x)*(1.-smoothstep(.48,.55,x))*step(.02,skin.z)*step(skin.z,.68);
        float mottled=texture2D(field,skin.xz*.39).g;
        vec3 dark=vec3(.005,.018,.029)*(.5+mottled);
        vec3 pearl=vec3(.123,.192,.205)*(.73+.34*mottled)*(1.-.82*gills);
        float freckles=texture2D(field,skin.xz*.47).r;
        pearl*=1.-.68*smoothstep(.72,.79,freckles)*smoothstep(.15,.55,x-skin.z);
        vec3 color=mix(dark,pearl,belly)*(.35+.67*max(dot(n,sun),0.)+.36*abs(n.y));
        color+=vec3(.06,.134,.135)*pow(1.-abs(dot(n,normalize(ray))),4.);
        gl_FragColor=vec4(haze(color,normalize(ray),length(ray))*.76,1.);
        #include <colorspace_fragment>
      }`,
    })
  );
  animal.frustumCulled = false;
  world.add(animal);
  return {
    update(t) {
      age.value = t;
      animal.visible = t >= 0 && t < 49;
      // Coast over the first lintel, then bank out into the open channel.
      const u = t - 7;
      animal.position.set(
        -0.38 * u - 0.16,
        9.91 + 0.13 * Math.sin(1.24 * t) + 1.61 * (1 - Math.cos(0.135 * u)),
        -4.56 + 0.94 * u
      );
      animal.rotation.set(-0.033, -0.39, 0.25 * Math.sin(0.54 * t + 0.26), 'YXZ');
      uniforms.visitor.value.set(...animal.position.toArray(), animal.visible ? 1 : 0);
    },
  };
}
