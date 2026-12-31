// Check the hosted control and eye projections without a physical display.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const origin = process.env.BASE || 'http://localhost:8000/';
async function check() {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 720 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.route('**/viewer/main.js', async (route) => {
      const main = require('node:fs').readFileSync(__dirname + '/../web/viewer/main.js', 'utf8');
      await route.fulfill({
        contentType: 'application/javascript',
        body: main.replace(
          'display.render(world, camera, focus);',
          'display.render(world, camera, focus);window.probe={stereo,camera,focus,scene};'
        ),
      });
    });
    await page.goto(new URL('gallery.html?scene=hearth&still&setup=1', origin).href);
    const slider = page.locator('.hearth-depth input');
    await slider.waitFor();
    await page.waitForFunction(() => window.probe);
    const label = page.locator('.hearth-depth span');
    assert.equal(await label.textContent(), '100%');
    await page.keyboard.press('p');
    assert.equal(await page.evaluate(() => document.body.innerText.trim()), '');
    const before = await page.screenshot();
    const measurements = await page.evaluate(async () => {
      const { stereo, camera, scene } = probe;
      const { alignEye } = await import('./viewer/display.js');
      const eyes = [-14.5, 48.5].map((x) => Object.freeze({ x, y: 7, z: 381 }));
      const frame = { mode: 'stereo', view: { eyes, routing: true } };
      let count = 0;
      function measure(pose) {
        const base = camera.clone();
        base.position.fromArray(pose.eye);
        base.fov = pose.fov;
        const pivot = base.position.clone().fromArray(pose.look);
        base.lookAt(pivot);
        base.updateMatrixWorld();
        const focus = base.position.distanceTo(pivot);
        const pair = eyes.map((_, i) => stereo.eye(frame, i, 1080, base, focus));
        if (Math.abs(pair[0].x + pair[1].x - 34) > 1e-6) throw Error('Tracking center moved');
        const points = [
          [0.117, 0.104, 0.219],
          [-0.209, 0.159, 0.19],
          [0, 0.426, -0.309],
        ];
        function project(eye) {
          const cam = base.clone();
          alignEye(cam, base, eye, focus);
          cam.updateMatrixWorld();
          return points.map((p) => pivot.clone().fromArray(p).project(cam));
        }
        const [l, r] = eyes.map(project),
          [a, b] = pair.map(project);
        const old = l.map((v, i) => (r[i].x - v.x) * 540);
        const tuned = a.map((v, i) => (b[i].x - v.x) * 540);
        const cut = old[0] < old[1] ? 0 : 1;
        if (Math.abs(tuned[cut] - 0.8 * old[cut]) > 1e-6 || tuned[2] <= old[2])
          throw Error('Expected less pop-out and more depth ' + JSON.stringify({ pose, old, tuned }));
        for (let i = 0; i < points.length; i++) {
          if (
            Math.abs(a[i].x + b[i].x - l[i].x - r[i].x) > 1e-6 ||
            Math.abs(a[i].y - l[i].y) > 1e-9 ||
            Math.abs(b[i].y - r[i].y) > 1e-9
          )
            throw Error('Framing or vertical parallax changed');
        }
        count++;
        return { old, tuned };
      }
      const fixed = scene.views.map(measure);
      for (let t = 0; t < 139; t += 0.5) measure(scene.tour(t));
      frame.view.routing = null;
      if (stereo.eye(frame, 0) !== eyes[0]) throw Error('Depth applied in flat mode');
      frame.view.routing = true;
      frame.mode = 'left';
      if (stereo.eye(frame, 1) !== eyes[1]) throw Error('Depth applied in test mode');
      return { count, front: fixed[0], close: fixed[3] };
    });
    for (const [key, pct] of [
      ['ArrowUp', 120],
      ['ArrowUp', 140],
      ['ArrowUp', 140],
      ['d', null],
      ['d', 140],
      ['ArrowDown', 120],
      ['ArrowDown', 100],
      ['ArrowDown', 80],
      ['ArrowDown', 60],
      ['ArrowDown', 60],
    ]) {
      await page.keyboard.press(key);
      assert.equal(await label.textContent(), pct ? pct + '%' : '基準');
      const actual = await page.evaluate(async () => {
        const { camera, focus, stereo } = probe;
        const { alignEye } = await import('./viewer/display.js');
        const eyes = [-14.5, 48.5].map((x) => ({ x, y: 7, z: 381 }));
        const frame = { mode: 'stereo', view: { eyes, routing: true } };
        const xs = eyes.map((_, i) => {
          const cam = camera.clone();
          alignEye(cam, camera, stereo.eye(frame, i, 1080, camera, focus), focus);
          cam.updateMatrixWorld();
          return camera.position.clone().set(0, 0.426, -0.309).project(cam).x * 540;
        });
        return xs[1] - xs[0];
      });
      const { old, tuned } = measurements.front;
      assert.ok(Math.abs(actual - (pct ? (tuned[2] * pct) / 100 : old[2])) < 1e-6);
    }
    assert.ok(before.equals(await page.screenshot()), 'Depth changed the flat preview');
    await page.keyboard.press('p');
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await label.textContent(), '80%');
    await page.keyboard.press('d');
    await page.reload();
    await slider.waitFor();
    assert.equal(await label.textContent(), '80%');
    assert.equal(await page.evaluate(() => localStorage.getItem('elf.shrine.depth')), null);
    assert.deepEqual(errors, []);
    console.log('Depth, tracked center, preview and persistence OK', measurements);
  } finally {
    await browser.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
