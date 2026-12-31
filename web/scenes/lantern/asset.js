import * as T from 'three';
import { GLTFLoader } from '../../vendor/three-addons/loaders/GLTFLoader.js';

export async function loadLantern() {
  const { scene: object } = await new GLTFLoader().loadAsync(
    new URL('lantern.glb', import.meta.url).href
  );
  let screen;
  object.traverse((mesh) => {
    if (!mesh.isMesh) return;
    mesh.castShadow = mesh.receiveShadow = true;
    const mat = mesh.material;
    if (mat.name === 'Oil screen') screen = mat;
    if (mat.map) mat.map.anisotropy = 4;
  });
  const light = new T.PointLight(0xffad55, 0.13, 1.38, 1.7);
  light.position.set(0, 1.256, 0);
  object.add(light);
  function shine(intensity, spill = 1) {
    screen.emissiveIntensity = 2.25 * intensity;
    light.intensity = 0.133 * intensity * spill;
  }
  return { object, light, screen, shine };
}
