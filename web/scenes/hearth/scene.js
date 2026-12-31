import * as T from 'three';
import { GLTFLoader } from '../../vendor/three-addons/loaders/GLTFLoader.js';
import { surface } from './surface.js';
import { fire } from './fire.js';
import { lens } from './lens.js';
import { depthControl } from '../../viewer/depth.js';

const views = [
  { eye: [0.004, 0.44, 1.13], look: [0, 0.426, 0], fov: 62 },
  { eye: [0.216, 0.34, 0.95], look: [-0.025, 0.342, 0.025], fov: 51 },
  { eye: [-0.235, 0.48, 0.974], look: [0.048, 0.357, 0], fov: 51 },
  { eye: [0.025, 0.242, 0.751], look: [0.083, 0.146, 0.18], fov: 46 },
  { eye: [-0.022, 0.69, 0.95], look: [0, 0.197, 0.018], fov: 50 },
];
function tour(t) {
  const a = (t * 2 * Math.PI) / 139;
  return {
    eye: [0.134 * Math.sin(a), 0.44 + 0.084 * Math.sin(2 * a), 1.13 - 0.144 * Math.sin(a) ** 2],
    look: [-0.013 * Math.sin(a), 0.426 - 0.077 * Math.sin(a) ** 2, 0.03],
    fov: 62 - 5 * Math.sin(a) ** 2,
  };
}
function hearthStereo() {
  // Centres of the two exposed cuts in models/hearth/build.py, in scene metres.
  const cuts = [new T.Vector3(0.117, 0.104, 0.219), new T.Vector3(-0.209, 0.159, 0.19)];
  const forward = new T.Vector3();
  const percent = (level) => 100 + 20 * (level - 3);
  const depth = depthControl({
    scene: 'hearth',
    label: '暖炉の奥行き',
    title: '手前の薪から奥の炉壁までの視差を調整します。',
    min: 1,
    max: 5,
    initial: 3,
    reference: 3,
    format: (n, compare) => (compare ? '基準' : percent(n) + '%'),
  });
  return {
    ...depth,
    eye(frame, index, width, base, focus) {
      const { eyes, routing } = frame.view;
      const eye = eyes[index];
      if (!routing || frame.mode !== 'stereo' || depth.comparing()) return eye;
      // Increase the full depth interval, tapering the gain for close-ups.
      const scale = percent(depth.value()) / 100;
      const gain = 1 + 0.2 * T.MathUtils.smoothstep(focus, 0.62, 1.02);
      const center = (eyes[0].x + eyes[1].x) * 0.5;
      const offset = (eye.x - center) * scale;
      // At axial distance d disparity is proportional to (1 - focus/d).
      // Offset both frusta so the nearer cut retains 80% of the uncorrected disparity.
      base.getWorldDirection(forward);
      const origin = base.position.dot(forward);
      const near = T.MathUtils.clamp(
        Math.min(cuts[0].dot(forward), cuts[1].dot(forward)) - origin,
        0.6 * focus,
        focus
      );
      const halfWidth = focus * base.aspect * Math.tan(T.MathUtils.degToRad(base.fov / 2));
      const z = ((eyes[0].z + eyes[1].z) * 0.5 - 380) / 1000;
      const shiftX = ((offset / 1000) * (gain - 0.8) * (focus - near)) / ((near + z) * halfWidth);
      return { x: center + offset * gain, y: eye.y, z: eye.z, shiftX };
    },
  };
}
async function texture(file) {
  const tex = await new T.TextureLoader().loadAsync(new URL(file, import.meta.url).href);
  tex.flipY = false;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 4;
  return { value: tex };
}
export async function create(renderer) {
  const world = new T.Scene();
  const [{ scene: model }, Char, Heart, stone] = await Promise.all([
    new GLTFLoader().loadAsync(new URL('hearth.glb', import.meta.url).href),
    texture('bark.png'),
    texture('end.png'),
    texture('stone.png'),
  ]);
  const clock = { value: 0 },
    glow = { value: new T.Vector4() };
  const uniforms = { clock, glow, Char, Heart, stone };
  model.traverse((o) => {
    if (o.isMesh) o.material = surface(o.material.name, uniforms);
  });
  world.add(model);
  const advance = fire(renderer, world, uniforms);
  return {
    world,
    views,
    tour,
    stereo: hearthStereo(),
    finish: lens(renderer),
    constrain(p) {
      p.x = T.MathUtils.clamp(p.x, -0.35, 0.35);
      p.y = T.MathUtils.clamp(p.y, 0.09, 0.93);
      p.z = T.MathUtils.clamp(p.z, 0.57, 1.29);
    },
    update(t) {
      clock.value = t * 0.75;
      advance(clock.value);
    },
  };
}
