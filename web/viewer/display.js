import { navigation, sceneLinks } from './navigation.js';
import * as T from 'three';
import { APERTURE, createDriver, ThreeWeave, mountUI } from '../vendor/elf-mn1.js';

// Keep scene units in metres. Converge at the chosen scenic focus distance.
// Native panel optics are meant for a 68 mm model, so here each eye uses a
// wide, off-axis view into the landscape instead of a telephoto projection.
export function alignEye(camera, base, eye, distance) {
  const x = eye.x / 1000,
    y = eye.y / 1000,
    z = (eye.z - 380) / 1000;
  camera.copy(base);
  camera.translateX(x);
  camera.translateY(y);
  camera.translateZ(z);
  const top = distance * Math.tan(T.MathUtils.degToRad(base.fov / 2));
  const scale = base.near / (distance + z);
  camera.projectionMatrix.makePerspective(
    (-top * base.aspect - x) * scale,
    (top * base.aspect - x) * scale,
    (top - y) * scale,
    (-top - y) * scale,
    base.near,
    base.far
  );
  // Shift the convergence plane horizontally without moving the tracked
  // midpoint or changing the vertical projection. Units are NDC.
  if (eye.shiftX) camera.projectionMatrix.elements[8] -= eye.shiftX;
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

export function createDisplay(renderer, stereo, finish, playback, sceneName) {
  renderer.info.autoReset = false;
  function draw(world, eye, target) {
    if (finish) return finish.render(world, eye, target);
    renderer.setRenderTarget(target);
    renderer.render(world, eye);
  }
  const canvas = renderer.domElement;
  const camera = new T.PerspectiveCamera();
  let driver,
    weave,
    buffers,
    ui,
    current = false;
  let mode = 'preview';
  function controls() {
    if (!ui) {
      ui = mountUI({ driver, title: navigator.serial ? 'ELF-MN1' : '鑑賞' });
      // Keep the driver's calibration and diagnostic tools on the Ripple page.
      for (const section of ui.root.querySelectorAll(':scope > details')) section.remove();
      if (!navigator.serial) {
        ui.root.replaceChildren(ui.parts.title, ui.parts.close);
      }
      playback.mount(ui.root);
      if (navigator.serial) stereo?.mount(ui.root);
      sceneLinks(ui.root, sceneName, driver);
    }
    return ui;
  }
  const ready = createDriver()
    .then((d) => {
      driver = d;
      if (new URLSearchParams(location.search).get('setup') === '1') controls().toggle(true);
    })
    .catch(console.error);
  async function command(key) {
    await ready;
    if (!driver) return;
    if (key === 'p') {
      const open = ui?.isOpen;
      // Release a focused checkbox before hiding it so Space pauses the film.
      if (open && ui.root.contains(document.activeElement)) document.activeElement.blur();
      controls().toggle(!open);
      return;
    }
    if (ui?.isOpen) {
      ui.parts[{ c: 'connect', m: 'current', f: 'show' }[key]].click();
      return;
    }
    try {
      if (key === 'c') await (driver.connected ? driver.disconnect() : driver.connect());
      if (key === 'm') await driver.show(document.documentElement, { current: true });
      if (key === 'f') await driver.show();
    } catch (error) {
      const panel = controls();
      panel.toggle(true);
      if (key !== 'c') panel.parts.current.hidden = false;
      panel.message(error.message);
    }
  }
  function render(world, base, focus) {
    renderer.info.reset();
    const frame = driver?.frame();
    const panel = !!frame?.onPanel;
    mode = !panel ? 'preview' : frame.view.routing ? frame.mode : 'flat';
    if (panel !== current) {
      current = panel;
      canvas.classList.toggle('panel', panel);
    }
    const height = panel
      ? frame.raster.h
      : Math.min(2160, Math.round(Math.min(innerHeight, innerWidth * 2) * devicePixelRatio));
    const width = panel ? frame.raster.w : Math.round(height / 2);
    if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
    // Direct 3D rendering needs depth. A finished eye is only a colour image.
    const depthBuffer = finish?.needsDepth ?? true;
    if (buffers && (!panel || buffers[0].depthBuffer !== depthBuffer)) {
      for (const buffer of buffers) buffer.dispose();
      buffers = null;
    }
    if (!panel) {
      draw(world, base, null);
      return;
    }
    weave ??= new ThreeWeave(T, renderer);
    buffers ??= [0, 1].map(() => new T.WebGLRenderTarget(APERTURE.w, APERTURE.h, { depthBuffer }));
    for (let i = 0; i < 2; i++) {
      // A scene may adjust its virtual eye without altering panel calibration.
      const eye = stereo?.eye(frame, i, APERTURE.w, base, focus) ?? frame.view.eyes[i];
      alignEye(camera, base, eye, focus);
      draw(world, camera, buffers[i]);
    }
    stereo?.reset?.();
    // A scene with its own display response has already encoded both eyes.
    weave.draw({
      left: buffers[0].texture,
      right: buffers[1].texture,
      frame,
      linear: finish?.linearOutput ?? true,
    });
  }
  navigation(sceneName, () => command('p'));
  return {
    render,
    command,
    get mode() {
      return mode;
    },
  };
}
