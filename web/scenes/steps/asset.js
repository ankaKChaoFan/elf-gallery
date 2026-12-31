import { TextureLoader } from 'three';
import { GLTFLoader } from '../../vendor/three-addons/loaders/GLTFLoader.js';

export function loadDeposits() {
  return new TextureLoader().loadAsync(new URL('deposits.png', import.meta.url).href);
}

export async function loadSteps() {
  const { scene } = await new GLTFLoader().loadAsync(new URL('steps.glb', import.meta.url).href);
  scene.traverse((m) => {
    if (!m.isMesh) return;
    m.castShadow = m.receiveShadow = true;
    if (m.material.map) m.material.map.anisotropy = 4;
  });
  return scene;
}
