import { navigation, sceneLinks } from './viewer/navigation.js';
import * as THREE from './vendor/three.module.min.js';
import { APERTURE, ThreeWeave, createDriver, mountUI, placeCamera } from './vendor/elf-mn1.js';

const driver = await createDriver();
const renderer = new THREE.WebGLRenderer();
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04101d);
const weave = new ThreeWeave(THREE, renderer);
const camera = new THREE.Camera();
const targets = [0, 1].map(() => new THREE.WebGLRenderTarget(APERTURE.w, APERTURE.h, { samples: 2 }));

// The beads mark the front and back of each ring.
scene.add(new THREE.HemisphereLight(0xd4efff, 0x5e557c, 1.6));
function light(x, y, z, color, intensity) {
  const lamp = new THREE.DirectionalLight(color, intensity);
  lamp.position.set(x, y, z);
  scene.add(lamp);
}
light(-2, 4, 3, 0xfff2d4, 3);
light(3, 1, -2, 0x72eaff, 5);
light(1, -3, 1, 0xff937a, 1.4);

const bead = new THREE.SphereGeometry(1.45, 24, 16);
const pearl = new THREE.MeshPhongMaterial({ color: 0xffdfb2, specular: 0xffffff, shininess: 24 });
const rings = Array.from({ length: 23 }, (_, i) => {
  const t = (i - 11) / 11;
  const r = 6 + 18 * Math.cos((t * Math.PI) / 2);
  const color = new THREE.Color(0x48dfdf).lerp(new THREE.Color(0x394adf), Math.abs(t));
  const metal = new THREE.MeshPhongMaterial({ color, specular: 0xbbefff, shininess: 42 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.48, 10, 96), metal);
  ring.position.set(0, t * 46, -5);
  const point = new THREE.Mesh(bead, pearl);
  point.position.x = r;
  ring.add(point);
  scene.add(ring);
  return ring;
});

const help = document.createElement('div');
help.textContent = !window.isSecureContext
  ? 'センサー接続には localhost または HTTPS で開いてください。'
  : !navigator.serial
    ? '接続には Web Serial 対応ブラウザが必要です。'
    : 'ELF-MN1 のポートを 2 つ選んで接続し、全画面表示に切り替えます。';
const ui = mountUI({
  driver,
  title: 'Ripple  /  ELF-MN1',
  sections: [{ title: '接続テスト', element: help }],
});
navigation('ripple', () => ui.toggle(true));
sceneLinks(ui.root, 'ripple', driver);
ui.toggle(new URLSearchParams(location.search).get('setup') === '1');
addEventListener('keydown', (event) => ui.key(event));

renderer.setAnimationLoop((ms) => {
  const frame = driver.frame();
  const { w, h } = frame.raster;
  if (renderer.domElement.width !== w || renderer.domElement.height !== h) renderer.setSize(w, h, false);
  rings.forEach((ring, i) => {
    const phase = ms * 0.00058 + i * 0.28;
    ring.rotation.set(1.35 + 0.24 * Math.sin(phase), 0.18 * Math.cos(phase), phase, 'YXZ');
    ring.position.x = 3 * Math.sin(phase);
  });
  for (let eye = 0; eye < (frame.onPanel ? 2 : 1); eye++) {
    placeCamera(camera, frame.view, eye);
    renderer.setRenderTarget(targets[eye]);
    renderer.render(scene, camera);
  }
  weave.draw({ left: targets[0].texture, right: targets[frame.onPanel ? 1 : 0].texture, frame });
});
