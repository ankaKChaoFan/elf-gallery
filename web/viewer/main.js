import * as T from 'three';
import { scenes } from '../scenes/index.js';
import { createDisplay } from './display.js';
import { createCamera } from './camera.js';

const query = new URLSearchParams(location.search);
const requested = query.get('scene');
const sceneName = Object.hasOwn(scenes, requested) ? requested : 'shrine';
const renderer = new T.WebGLRenderer({ antialias: true, alpha: false });
const canvas = document.body.appendChild(renderer.domElement);
const scene = await (await scenes[sceneName]()).create(renderer);
const { world, update, command, stereo, finish } = scene;
let light = query.get('light') || 'auto',
  time = 0,
  paused = query.has('still');
let dirty = true,
  last;
function redraw() {
  dirty = true;
}
const playback = createCamera(sceneName, scene, query, canvas, redraw, () => display.command('p'));
const { camera } = playback;
const display = createDisplay(renderer, stereo, finish, playback, sceneName);
const measure = query.get('measure') === '1' ? (await import('./measure.js')).frameLog(sceneName) : null;

addEventListener('keydown', (e) => {
  if (e.altKey || e.metaKey || e.ctrlKey || e.repeat) return;
  const key = e.key.toLowerCase();
  if (
    e.target.matches?.('.mn1-ui:not([hidden]) :is(input,select,button)') &&
    (key.startsWith('arrow') || key === ' ')
  )
    return;
  redraw();
  if (stereo?.key(key)) {
    e.preventDefault();
    return;
  }
  if (/^[1-9]$/.test(key)) playback.select(Number(key) - 1);
  if (key === 'l') light = light === 'deep' ? 'day' : 'deep';
  if (key === 't') light = 'auto';
  if (key === ' ') {
    e.preventDefault();
    paused = !paused;
    last = undefined;
  }
  if (key === 'a') playback.toggle();
  if (['c', 'f', 'm', 'p'].includes(key)) display.command(key).catch(console.error);
  command?.(key);
});

addEventListener('input', redraw);
addEventListener('resize', redraw);
document.addEventListener('fullscreenchange', redraw);
document.addEventListener('visibilitychange', () => {
  last = undefined;
});
renderer.setAnimationLoop((ms) => {
  if (paused && !dirty && !document.fullscreenElement) return;
  dirty = false;
  const dt = last === undefined || paused ? 0 : (ms - last) / 1000;
  last = ms;
  time += dt;
  const focus = playback.frame(dt);
  update(time, light);
  display.render(world, camera, focus);
  measure?.(dt, display.mode, canvas);
});
