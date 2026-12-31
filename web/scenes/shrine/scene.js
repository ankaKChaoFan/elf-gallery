import { trimPath } from './ranges.js';
import { depthTarget, setupStaticShadow } from '../../viewer/shadows.js';
import { encounters } from './events.js';
import { views } from './views.js';
import { createFinish } from './finish.js';
import { seaStereo } from './depth.js';
import * as T from 'three';
import { extendGates, voyage } from './horizon.js';
import { createTide } from './tide.js';
import { GLTFLoader } from '../../vendor/three-addons/loaders/GLTFLoader.js';
import { loadLantern } from '../lantern/asset.js';
import { loadTorii } from '../torii/asset.js';
import { loadSteps, loadDeposits } from '../steps/asset.js';
import {
  submerge,
  waterMaterial,
  terrainMaterial,
  noiseField,
  moteMaterial,
  lampGlow,
} from './water.js';

// One static depth pass, reused by all views and both eyes.
function sunMap(renderer, model) {
  const shadow = depthTarget(2048);
  const sun = new T.OrthographicCamera(-19, 19, 19, -19, 0.1, 70);
  sun.position.set(-9, 32, -19);
  sun.lookAt(0, 2, -9);
  sun.updateMatrixWorld();
  const pass = new T.Scene();
  pass.add(model);
  // Respect the gaps between fronds in the shared caustic occlusion map.
  const solid = new T.MeshDepthMaterial({ side: T.DoubleSide });
  const originals = new Map();
  model.traverse((m) => {
    if (!m.isMesh) return;
    const { map, alphaTest } = m.material;
    originals.set(m, m.material);
    m.material =
      map && alphaTest > 0 ? new T.MeshDepthMaterial({ side: T.DoubleSide, map, alphaTest }) : solid;
  });
  renderer.setRenderTarget(shadow);
  renderer.render(pass, sun);
  renderer.setRenderTarget(null);
  for (const [m, material] of originals) {
    if (m.material !== solid) m.material.dispose();
    m.material = material;
  }
  solid.dispose();
  return {
    sunlight: { value: shadow.depthTexture },
    sunMatrix: { value: new T.Matrix4().multiplyMatrices(sun.projectionMatrix, sun.matrixWorldInverse) },
  };
}

// Keep the camera above the climb and inside the outer reef.
function constrain(eye) {
  const floor = [
    [0.3, 6],
    [4.55, 15],
    [13.1, 16],
    [21.55, 13],
  ].reduce((z, [start, n]) => z + 0.168 * T.MathUtils.clamp((-eye.z - start) / 0.4 + 1, 0, n), 0);
  eye.x = T.MathUtils.clamp(eye.x, -6.5, 6.5);
  eye.y = T.MathUtils.clamp(eye.y, floor + 0.32 + Math.max(0, Math.abs(eye.x) - 2.2) * 0.7, 15);
}

export function depthAt(time, mode) {
  if (mode === 'day') return 0;
  if (mode === 'deep') return 1;
  return 0.5 - 0.5 * Math.cos((time * Math.PI) / 120);
}

export async function create(renderer) {
  const query = new URLSearchParams(location.search);
  const oblique = { value: query.get('side') === '0' ? 0 : 1 };
  const world = new T.Scene();
  const [{ scene: blocks }, lantern, gate, steps, deposits] = await Promise.all([
    new GLTFLoader().loadAsync(new URL('approach.glb', import.meta.url).href),
    loadLantern(),
    loadTorii(),
    loadSteps(),
    loadDeposits(),
  ]);
  const model = new T.Group();
  const hero = lantern.object;
  hero.position.set(-1.405, 0.008, 0.16);
  hero.scale.setScalar(1.03);
  hero.rotation.set(-0.009, 0.137, 0.019);
  gate.position.set(0, 1.008, -3.42);
  model.add(blocks, hero, gate, steps);
  extendGates(model, gate);
  model.updateMatrixWorld(true);
  const seaShift = { value: 0 };
  trimPath(steps, seaShift);
  trimPath(blocks, seaShift);
  const uniforms = {
    ...sunMap(renderer, model),
    oblique,
    seaShift,
    clock: { value: 0 },
    deep: { value: 0 },
    field: { value: noiseField() },
    lamps: { value: [] },
    weather: { value: new T.Vector3() },
    procession: { value: new T.Vector4(0, 0, 0, 0) },
    visitor: { value: new T.Vector4(0, 0, 0, 0) },
    drift: { value: new T.Vector4() },
  };
  const finish = createFinish(renderer, query.get('post') !== '0');
  world.add(model);
  submerge(hero, uniforms);
  submerge(gate, uniforms);
  submerge(steps, { ...uniforms, deposits: { value: deposits } }, true);
  const hemi = new T.HemisphereLight(0x8fdce7, 0x598693);
  const key = new T.DirectionalLight(0xffedd0);
  key.position.set(-9, 30, -10);
  // Raking light from the open water. The stone and light direction stay
  // fixed, so both eyes can reuse the same close shadow map throughout.
  const side = new T.DirectionalLight(0xfff5d9);
  side.target.position.set(0, 3.48, -2.5);
  side.position.copy(side.target.position).add(new T.Vector3(-7.6, 7.8, 8.2));
  setupStaticShadow(renderer, side, 2048);
  Object.assign(side.shadow.camera, {
    left: -4.5,
    right: 4.5,
    top: 4.9,
    bottom: -4.9,
    near: 0.1,
    far: 21,
  });
  side.shadow.camera.updateProjectionMatrix();
  side.shadow.normalBias = 0.002;
  side.shadow.bias = -0.00018;
  side.shadow.radius = 3.0;
  world.add(hemi, key, side, side.target);
  const lamps = [];
  gate.traverse((m) => {
    if (m.material?.name === 'Cinnabar') uniforms.cedar = { value: m.material.map };
  });
  hero.traverse((m) => {
    if (m.material?.name === 'Tidal granite') {
      uniforms.mineral = { value: m.material.map };
      uniforms.relief = { value: m.material.normalMap };
    }
  });
  blocks.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const { name, color } = mesh.material;
    if (name === 'Amber') {
      const positions = mesh.geometry.attributes.position;
      const sources = [];
      // Extract each distinct lantern center from the batched light boxes.
      for (let i = 0; i < positions.count; i++) {
        const p = new T.Vector3().fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
        let cluster = lamps.find((l) => l.seed.distanceTo(p) < 0.86);
        if (!cluster) lamps.push((cluster = { seed: p, box: new T.Box3() }));
        cluster.box.expandByPoint(p);
        sources.push(cluster);
      }
      const offsets = new T.BufferAttribute(new Float32Array(positions.count * 3), 3);
      const delta = new T.Vector3(),
        center = new T.Vector3();
      sources.forEach(({ box }, i) => {
        delta
          .fromBufferAttribute(positions, i)
          .applyMatrix4(mesh.matrixWorld)
          .sub(box.getCenter(center));
        offsets.setXYZ(i, delta.x, delta.y, delta.z);
      });
      mesh.geometry.setAttribute('lampOffset', offsets);
    }
    mesh.material = terrainMaterial(uniforms, color, name);
  });
  const lights = lamps.map((l) => l.box.getCenter(new T.Vector3()));
  lights.unshift(lantern.light.getWorldPosition(new T.Vector3()));
  // Select the two nearest pairs within each section of the climb.
  uniforms.lamps.value = lights.filter((p) => Math.abs(p.x) < 1.9).sort((a, b) => b.z - a.z);
  if (uniforms.lamps.value.length !== 20) throw new Error('Expected ten light pairs along the path');
  const sky = new T.Mesh(new T.SphereGeometry(95, 48, 24), waterMaterial(uniforms));
  sky.frustumCulled = false;
  sky.renderOrder = 3;
  world.add(sky);
  world.add(lampGlow(lights, uniforms));
  const coords = [];
  let seed = 733;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < 3800; i++) coords.push(22 * random() - 11, 13 * random(), 10 - 39 * random());
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  const motes = new T.Points(geo, moteMaterial(uniforms));
  world.add(motes);
  const tide = createTide(world, uniforms);
  const event = query.get('event') || 'auto';
  const episodes = encounters(world, uniforms, random, event);

  function command(key) {
    if (key === 'j') oblique.value = 1 - oblique.value;
    if (key === 'k') finish.toggle();
    episodes.command(key);
  }

  function update(time, mode) {
    uniforms.clock.value = time;
    tide.update(time);
    const depth = episodes.update(time, depthAt(time, mode));
    uniforms.deep.value = depth;
    const sideWeight = oblique.value;
    hemi.intensity = (0.54 - 0.22 * depth) * (1 - 0.23 * sideWeight);
    key.intensity = (3.26 - 1.99 * depth) * (1 - 0.19 * sideWeight);
    side.color.setHex(sideWeight ? 0xffd69c : 0xfff5d9);
    side.intensity = (2.91 - 1.96 * depth) * (1 + 0.45 * sideWeight);
    const flow = uniforms.procession.value;
    const kindle = flow.x * Math.exp(-0.41 * flow.z * flow.z);
    lantern.shine((1 + 0.26 * depth) * (1 - 0.49 * flow.x + 1.7 * kindle), 3.1);
  }

  return {
    world,
    finish,
    stereo: seaStereo(uniforms.seaShift),
    views,
    tour: (seconds) => voyage(seconds + 12),
    rememberCamera: !query.has('event'),
    constrain,
    command,
    update,
  };
}
