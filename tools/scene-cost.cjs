// Run against the gallery in an isolated Playwright tab. No serial device
// required. The output is a workload estimate, never a GPU timing result.
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const name = process.argv[2] || 'shrine';
const duration = Number(process.argv[3] || 360);
const origin = process.env.BASE || 'http://localhost:8000/';
assert.ok(Number.isInteger(duration) && duration > 0);

// Track the storage requested by the current WebGL2 gallery. Ignore the
// canvas, shader programs, driver padding, CPU copies and 1x1 placeholders.
function allocations() {
  const p = WebGL2RenderingContext.prototype,
    live = new Map();
  function track(key, observe) {
    const fn = p[key];
    p[key] = function (...args) {
      observe.apply(this, args);
      return fn.apply(this, args);
    };
  }
  track('bufferData', function (target, data) {
    const binding =
      target === this.ARRAY_BUFFER ? this.ARRAY_BUFFER_BINDING : this.ELEMENT_ARRAY_BUFFER_BINDING;
    live.set(this.getParameter(binding), { kind: 'buffer', bytes: data.byteLength ?? data });
  });
  function store(id, kind, format, w, h, levels = 1) {
    const size = [
      this.SRGB8_ALPHA8,
      this.RGBA8,
      this.RG16F,
      this.DEPTH_COMPONENT24,
      this.DEPTH_COMPONENT32F,
    ].includes(format)
      ? 4
      : format === this.DEPTH_COMPONENT16
        ? 2
        : format === this.R8
          ? 1
          : 0;
    if (!size) throw Error('Check storage of WebGL format ' + format);
    let bytes = 0;
    for (let i = 0; i < levels; i++) bytes += Math.max(1, w >> i) * Math.max(1, h >> i) * size;
    live.set(id, { kind, format, w, h, levels, bytes });
  }
  track('texStorage2D', function (target, levels, format, w, h) {
    store.call(this, this.getParameter(this.TEXTURE_BINDING_2D), 'texture', format, w, h, levels);
  });
  track('texImage2D', function (target, level, format, w, h) {
    if (target === this.TEXTURE_2D && !level && w > 1)
      store.call(this, this.getParameter(this.TEXTURE_BINDING_2D), 'texture', format, w, h);
  });
  track('renderbufferStorage', function (target, format, w, h) {
    store.call(this, this.getParameter(this.RENDERBUFFER_BINDING), 'renderbuffer', format, w, h);
  });
  for (const kind of ['Buffer', 'Texture', 'Renderbuffer'])
    track('delete' + kind, (id) => live.delete(id));
  window.storage = () => {
    const totals = {};
    for (const { kind, bytes, levels } of live.values()) {
      const key = kind === 'texture' && levels > 1 ? 'mipTextures' : kind;
      totals[key] = (totals[key] || 0) + bytes;
    }
    return { ...totals, total: Object.values(totals).reduce((a, b) => a + b, 0) };
  };
}

async function sample({ duration, name }) {
  const { scene, renderer, camera, display } = window.test;
  const { APERTURE } = await import('./vendor/elf-mn1.js');
  const { world, views, update, tour } = scene;
  function draw(pose, t) {
    camera.position.fromArray(pose.eye);
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(...pose.look);
    update(t, 'auto');
    const focus = Math.hypot(...pose.eye.map((v, i) => v - pose.look[i]));
    display.render(world, camera, focus);
    const { calls, triangles, points } = renderer.info.render;
    return { calls, triangles, points };
  }
  // Render real mono frames first, including the once-only shadows.
  const cold = draw(views[0], 0);
  const mono = draw(views[0], 0);
  const flatStorage = window.storage();
  const gl = renderer.getContext();
  const { w, h } = APERTURE;
  window.panelTest = {
    mode: 'stereo',
    onPanel: true,
    raster: { w: 3840, h: 2160 },
    viewport: { x: (3840 - w) / 2, y: 0, width: w, height: h },
    view: { eyes: [-31.5, 31.5].map((x) => ({ x, y: 0, z: 380 })), routing: new Float32Array(24) },
  };
  const stereo = draw(views[0], 0);
  gl.finish();
  if (stereo.calls !== window.leftEye.calls + window.rightEye.calls + 1) throw Error('Check weave pass');
  // display.render resets the counters. Both eyes share the heat transport.
  const shared = {};
  if (name === 'hearth') {
    function tick(t) {
      renderer.info.reset();
      update(t, 'auto');
      const { calls, triangles } = renderer.info.render;
      return { calls, triangles };
    }
    // The fire clock runs at 75%, so four display frames at 60 Hz
    // advance three simulation steps. Repeating a timestamp must do no work.
    const frames = [1, 2, 3, 4].map((i) => tick(i / 60));
    shared.heatStepsPerFrame60Hz = frames.map((f) => f.calls);
    if (
      shared.heatStepsPerFrame60Hz.join() !== '0,1,1,1' ||
      tick(4 / 60).calls ||
      tick(6 / 60).calls !== 1 ||
      tick(8 / 60).calls !== 2
    )
      throw Error('Check hearth speed, pause and heat transport');
  }
  // Keep Three.js culling, instancing, passes, render targets and counters.
  // Skip rasterisation only after the mono and stereo reference frames.
  for (const op of [
    'drawArrays',
    'drawElements',
    'drawArraysInstanced',
    'drawElementsInstanced',
    'clear',
    'blitFramebuffer',
  ])
    gl[op] = () => {};
  const repeated = draw(views[0], 0);
  if (JSON.stringify(repeated) !== JSON.stringify(stereo)) throw Error('Unstable warm-up');
  const fixed = views.map((pose, i) => ({ view: i + 1, ...draw(pose, 0) }));
  const samples = [];
  if (tour) for (let t = 0; t < duration; t++) samples.push({ t, ...draw(tour(t), t) });
  function summary(key) {
    const sorted = samples.slice().sort((a, b) => a[key] - b[key]);
    const at = (p) => sorted[Math.ceil(sorted.length * p) - 1][key];
    return { min: sorted[0][key], median: at(0.5), p95: at(0.95), max: at(1), maxAt: sorted.at(-1).t };
  }
  const effects = {};
  if (name === 'shrine') {
    effects.ambient = draw(views[0], 12);
    for (const event of ['ray', 'silver', 'night', 'lights', 'storm']) {
      update(0, 'auto');
      await scene.command('h');
      effects[event] = draw(views[0], 12);
    }
  }
  const assets = performance
    .getEntriesByType('resource')
    .filter((e) => e.name.startsWith(location.origin + '/scenes/') && !e.name.endsWith('.js'))
    .map((e) => ({
      file: new URL(e.name).pathname,
      encoded: e.encodedBodySize,
      decoded: e.decodedBodySize,
    }));
  assets.sort((a, b) => a.file.localeCompare(b.file));
  const sum = (key) => assets.reduce((v, a) => v + a[key], 0);
  const assetBytes = { encoded: sum('encoded'), decoded: sum('decoded') };
  const stereoStorage = window.storage();
  // Check that changing modes releases unused attachments and that
  // repeating a transition doesn't accumulate a second pair of eye targets.
  const transitions = {};
  if (name === 'shrine') {
    const panel = window.panelTest;
    for (let i = 0; i < 2; i++) {
      for (const mode of ['direct', 'composite', 'preview', 'panel']) {
        if (mode === 'direct' || mode === 'composite') await scene.command('k');
        window.panelTest = mode === 'preview' ? null : panel;
        draw(views[0], 0);
        const bytes = window.storage().total;
        if (i && transitions[mode] !== bytes) throw Error('Storage drift on ' + mode);
        transitions[mode] = bytes;
      }
    }
    if (transitions.panel !== stereoStorage.total || transitions.preview >= transitions.panel)
      throw Error('Unexpected eye buffer lifetime');
  }
  if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) throw Error('WebGL error');
  return {
    name,
    assetBytes,
    assets,
    cold,
    mono,
    stereo,
    ...shared,
    fixed,
    effects,
    flatStorage,
    stereoStorage,
    transitions,
    tour: tour ? { duration, triangles: summary('triangles'), calls: summary('calls') } : null,
  };
}

async function run() {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 2160 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('response', (r) => {
      if (!r.ok()) errors.push(r.url());
    });
    await page.addInitScript(allocations);
    // Instrument only this tab, using the local viewer matching the server.
    for (const file of ['main', 'display']) {
      let body = fs.readFileSync(__dirname + '/../web/viewer/' + file + '.js', 'utf8');
      if (file === 'main') {
        const cut = body.indexOf('renderer.setAnimationLoop');
        assert.ok(cut > 0, 'Update the viewer instrumentation');
        body = body.slice(0, cut) + 'window.test={scene,renderer,camera,display,sceneName};';
      } else
        body = body
          .replace('const frame = driver?.frame();', 'const frame=window.panelTest||driver?.frame();')
          .replace(
            'draw(world, camera, buffers[i]);',
            `
          const before=renderer.info.render.calls;
          draw(world, camera, buffers[i]);
          window[i?'rightEye':'leftEye']={calls:renderer.info.render.calls-before};`
          );
      await page.route('**/viewer/' + file + '.js', (r) =>
        r.fulfill({ body, contentType: 'application/javascript' })
      );
    }
    const url = new URL('gallery.html', origin);
    url.search = new URLSearchParams({ scene: name, event: 'none', camera: 'fixed' });
    await page.goto(url.href);
    await page.waitForFunction(() => window.test);
    assert.equal(await page.evaluate(() => test.sceneName), name);
    const result = await page.evaluate(sample, { duration, name });
    assert.deepEqual(errors, []);
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
