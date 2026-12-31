import { setupStaticShadow } from '../../viewer/shadows.js';
import * as T from 'three';
import { loadTorii } from './asset.js';

function angle(degrees) {
  const a = T.MathUtils.degToRad(degrees);
  return { eye: [Math.sin(a) * 12, 3.86, Math.cos(a) * 12], look: [0, 2.8, 0], fov: 66 };
}
// Local coordinates relative to the centre of the first landing.
export const views = [
  angle(0),
  angle(52),
  angle(160),
  angle(271),
  { eye: [3.42, 3.7, 2.96], look: [1.965, 4.235, 0], fov: 48 },
  { eye: [-0.83, 1.16, 1.08], look: [-2.018, 0.723, 0.08], fov: 63 },
  { eye: [3.7, 3.91, 1.46], look: [2.73, 5.07, 0.05], fov: 54 },
  { eye: [-3.66, 6.72, -2.31], look: [-1.75, 5.01, 0], fov: 67 },
  { eye: [-3.68, 3.82, 1.06], look: [-2.815, 3.799, 0.04], fov: 55 },
];

export async function create(renderer) {
  const world = new T.Scene();
  const gate = await loadTorii();
  world.add(gate);
  world.background = new T.Color(0x152831);
  world.fog = new T.FogExp2(0x152831, 0.022);
  const floor = new T.Mesh(
    new T.PlaneGeometry(240, 240),
    new T.MeshStandardMaterial({ color: 0x273e44, roughness: 0.95 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  world.add(floor);
  const hemi = new T.HemisphereLight(0xdaf2ff, 0x9bbbbb, 1.14);
  const key = new T.DirectionalLight(0xffe3ba, 2.92);
  key.position.set(-4, 9, 5);
  key.target.position.y = 2.8;
  setupStaticShadow(renderer, key, 2048);
  Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 0.1, far: 21 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.004;
  key.shadow.bias = -0.00016;
  const edge = new T.DirectionalLight(0xc3f3ff, 2.1);
  edge.position.set(3, 4, -5);
  world.add(key, key.target, edge, hemi);
  return { world, views, autoplay: true, tour: (seconds) => angle(seconds * 4), update() {} };
}
