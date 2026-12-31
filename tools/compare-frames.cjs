// Compare raw WebGL pixels on the same browser/GPU before and after a change.
// Run once with --record <temporary-dir>, then with <temporary-dir> alone.
const { chromium } = require('playwright-core');
const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const record = process.argv[2] === '--record',
  dir = process.argv[record ? 3 : 2];
assert.ok(dir, 'Provide a temporary reference directory');
const base = process.env.BASE || 'http://localhost:8000/';
async function check() {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const main = fs.readFileSync(__dirname + '/../web/viewer/main.js', 'utf8');
    await page.route('**/viewer/main.js', (r) =>
      r.fulfill({
        contentType: 'application/javascript',
        body: main.replace(
          'renderer.setAnimationLoop((ms)',
          'window.probe={scene,renderer,camera,display};return;renderer.setAnimationLoop((ms)'
        ),
      })
    );
    await page.goto(new URL('gallery.html?scene=shrine&event=none', base).href);
    await page.waitForFunction(() => window.probe);
    if (record) fs.mkdirSync(dir, { recursive: true });
    const cases = [
      ['entry', 0, 1],
      ['lamp', 7, 7],
      ['side', 27, 2],
      ['steps', 63],
      ['shrine', 124],
      ['return', 186],
      ['sea', 282],
      ['left', 15, 1, '', 0],
      ['right', 15, 1, '', 1],
      ['no-post', 12, 1, 'k'],
      ['restore', 12, 1, 'k'],
      ...['ray', 'silver', 'night', 'lights', 'storm'].map((n) => [n, 9, 1, 'h']),
    ];
    let failures = 0,
      total = 0;
    for (const [name, ...args] of cases) {
      const data = await page.evaluate(async ([time, view, key, index]) => {
        const { scene, renderer, camera, display } = window.probe;
        const { world, views, tour, update, command, finish, stereo } = scene;
        const pose = view ? views[view - 1] : tour(time);
        camera.position.fromArray(pose.eye);
        camera.lookAt(...pose.look);
        camera.fov = pose.fov;
        camera.updateProjectionMatrix();
        const focus = Math.hypot(...pose.eye.map((v, i) => v - pose.look[i]));
        if (key) {
          update(0, 'auto');
          await command(key);
        }
        update(time, 'auto');
        const gl = renderer.getContext();
        const pixels = new Uint8Array(320 * 640 * 4);
        if (index == null) {
          display.render(world, camera, focus);
          gl.readPixels(0, 0, 320, 640, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        } else {
          const T = await import('./vendor/three.module.min.js');
          const { alignEye } = await import('./viewer/display.js');
          const eyes = [-31.5, 31.5].map((x) => ({ x, y: 0, z: 380 }));
          const eye = camera.clone();
          alignEye(eye, camera, eyes[index], focus);
          stereo.eye({ mode: 'stereo', view: { eyes, routing: true } }, index, 1080);
          const target = new T.WebGLRenderTarget(320, 640, { depthBuffer: finish.needsDepth ?? true });
          finish.render(world, eye, target);
          renderer.readRenderTargetPixels(target, 0, 0, 320, 640, pixels);
          renderer.setRenderTarget(null);
          target.dispose();
          stereo.reset();
        }
        if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL failed');
        let raw = '';
        for (let i = 0; i < pixels.length; i += 8192)
          raw += String.fromCharCode(...pixels.subarray(i, i + 8192));
        return btoa(raw);
      }, args);
      assert.deepEqual(errors, []);
      const file = path.join(dir, name + '.rgba'),
        pixels = Buffer.from(data, 'base64');
      assert.ok(pixels.some((v, i) => i % 4 !== 3 && v > 10));
      if (record) fs.writeFileSync(file, pixels, { flag: 'wx' });
      else {
        const before = fs.readFileSync(file);
        assert.equal(pixels.length, before.length);
        let changed = 0,
          max = 0,
          error = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          let diff = 0;
          for (let j = i; j < i + 4; j++) {
            const d = Math.abs(pixels[j] - before[j]);
            diff = Math.max(diff, d);
            error += d;
          }
          if (diff) changed++;
          max = Math.max(max, diff);
        }
        total += changed;
        const mean = error / pixels.length;
        console.log(name, { changed, max, mean });
        // SwiftShader can vary slightly at isolated edges even on replays
        // of the same build. Check both coverage and average byte error.
        if (changed > 40 || mean > 0.001) failures++;
      }
    }
    console.log({ cases: cases.length, record, failures, total });
    assert.equal(failures, 0);
  } finally {
    await browser.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
