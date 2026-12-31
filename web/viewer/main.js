import * as T from 'three';
import { scenes } from '../scenes/index.js';
import { createDisplay } from './display.js';
import { createCamera } from './camera.js';

// A viewer owns a single WebGL context. The document owns the display driver,
// so changing scenes releases off-screen targets without closing serial ports.
export async function start(sceneName, driver, signal, controls, reveal) {
  const query = new URLSearchParams(location.search);
  const ripple = sceneName === 'ripple';
  const module = await (ripple ? import('../ripple.js') : scenes[sceneName]());
  if (signal.aborted) return;
  const renderer = new T.WebGLRenderer({ antialias: !ripple, alpha: false });
  const canvas = renderer.domElement;
  const dispose = () => {
    renderer.setAnimationLoop(null);
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
  let ready = false;
  try {
    const scene = ripple ? null : await module.create(renderer);
    const measure =
      query.get('measure') === '1' ? (await import('./measure.js')).frameLog(sceneName) : null;
    if (signal.aborted) return;
    document.body.append(canvas);
    canvas.classList.toggle('ripple', ripple);
    let light = query.get('light') || 'auto',
      time = 0,
      paused = query.has('still');
    let dirty = true,
      last,
      first = true;
    const redraw = () => {
      dirty = true;
    };
    const { world, update, command, stereo, finish } = scene || {};
    const playback =
      scene && createCamera(sceneName, scene, query, canvas, redraw, controls.toggle, signal);
    const camera = playback?.camera;
    const display = scene && createDisplay(renderer, stereo, finish, driver);
    const drawRipple = ripple && module.createRipple(renderer, driver);
    controls.mount(sceneName, playback, stereo);
    addEventListener(
      'keydown',
      (e) => {
        if (e.altKey || e.metaKey || e.ctrlKey || e.repeat || e.defaultPrevented) return;
        const key = e.key.toLowerCase();
        if (
          (e.target.matches?.('input,select') && key.startsWith('arrow')) ||
          (e.target.matches?.('input,select,button,a,summary') && key === ' ')
        )
          return;
        redraw();
        if (stereo?.key(key)) {
          e.preventDefault();
          return;
        }
        if (/^[1-9]$/.test(key)) playback?.select(Number(key) - 1);
        if (key === 'l') light = light === 'deep' ? 'day' : 'deep';
        if (key === 't') light = 'auto';
        if (key === ' ') {
          e.preventDefault();
          paused = !paused;
          last = undefined;
        }
        if (key === 'a') playback?.toggle();
        command?.(key);
      },
      { signal }
    );
    for (const type of ['input', 'resize', 'fullscreenchange'])
      addEventListener(type, redraw, { signal });
    driver.addEventListener('change', redraw, { signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        last = undefined;
      },
      { signal }
    );
    signal.addEventListener('abort', dispose, { once: true });
    ready = true;
    renderer.setAnimationLoop((ms) => {
      if (paused && !dirty && !driver.last.onPanel) return;
      dirty = false;
      const dt = last === undefined || paused ? 0 : (ms - last) / 1000;
      last = ms;
      time += dt;
      if (drawRipple) drawRipple(time);
      else {
        const focus = playback.frame(dt);
        update(time, light);
        display.render(world, camera, focus);
        measure?.(dt, display.mode, canvas);
      }
      if (first) {
        first = false;
        reveal();
      }
    });
  } finally {
    if (!ready) dispose();
  }
}
