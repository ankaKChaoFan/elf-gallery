import { setupStaticShadow } from '../../viewer/shadows.js';
import * as T from 'three';
import { loadLantern } from './asset.js';

function angle(degrees) {
  const a = T.MathUtils.degToRad(degrees);
  return { eye: [Math.sin(a) * 3.9, 1.64, Math.cos(a) * 3.9], look: [0, 0.986, 0], fov: 35.8 };
}
const views = [
  ...[20, 90, 180, 270].map(angle),
  { eye: [0.94, 1.84, 1.3], look: [0.08, 1.38, 0], fov: 53 },
  { eye: [0.696, 1.69, 0.75], look: [0.246, 1.507, 0.218], fov: 48 },
  { eye: [-0.89, 0.57, 1.53], look: [0, 0.48, 0], fov: 51 },
  { eye: [0.23, 1.32, 1.24], look: [0, 1.26, 0], fov: 44 },
  { eye: [1.73, 2.8, 2.4], look: [0, 1.52, 0], fov: 47 },
];

export async function create(renderer) {
  const world = new T.Scene();
  const { object, shine } = await loadLantern();
  world.add(object);
  world.background = new T.Color(0x1d3039);
  world.fog = new T.FogExp2(0x1d3039, 0.049);
  const floor = new T.Mesh(
    new T.PlaneGeometry(100, 100),
    new T.MeshStandardMaterial({ color: 0x344956, roughness: 1 })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  world.add(floor);
  const hemi = new T.HemisphereLight(0xe5f5ff, 0x9ba796, 1.21);
  const key = new T.DirectionalLight(0xffefdd, 2.05);
  setupStaticShadow(renderer, key, 1536);
  Object.assign(key.shadow.camera, {
    left: -1.65,
    right: 1.65,
    top: 1.65,
    bottom: -1.65,
    near: 0.1,
    far: 13,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.002;
  key.shadow.bias = -0.00018;
  key.target.position.y = 0.89;
  const edge = new T.DirectionalLight(0xbbeaff, 1.45);
  edge.position.set(2, 3, -3);
  world.add(key, key.target, edge, hemi);
  let rake = false;
  function setKey() {
    if (rake) key.position.set(-4, 2, 0.72);
    else key.position.set(-2.75, 5, 3.6);
    hemi.intensity = rake ? 0.66 : 1.21;
    key.intensity = rake ? 2.72 : 2.05;
    renderer.shadowMap.needsUpdate = true;
  }
  setKey();
  return {
    world,
    views,
    autoplay: true,
    tour: (seconds) => angle(20 + seconds * 5),
    command(key) {
      if (key === 'r') {
        rake = !rake;
        setKey();
      }
    },
    update(time, light) {
      shine(light === 'deep' ? 0 : 1);
    },
  };
}
