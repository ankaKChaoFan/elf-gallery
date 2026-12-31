// Exercise the hosted viewer one frame at a time, including a complete trip.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const origin = process.env.BASE || 'http://localhost:8000/';
async function check() {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 640 }, hasTouch: true });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    page.on('response', (r) => {
      if (!r.ok()) errors.push(r.url());
    });
    const main = fs.readFileSync(__dirname + '/../web/viewer/main.js', 'utf8');
    await page.route('**/viewer/main.js', (r) =>
      r.fulfill({
        contentType: 'application/javascript',
        body: main.replace(
          'display.render(world, camera, focus);',
          'display.render(world, camera, focus);window.sample={eye:camera.position.toArray(),time,focus};'
        ),
      })
    );
    await page.addInitScript(() => {
      window.queue = [];
      window.requestAnimationFrame = (fn) => queue.push(fn);
    });
    const press = (key) => page.keyboard.press(key);
    async function frame(t) {
      const sample = await page.evaluate((t) => {
        queue.splice(0).forEach((fn) => fn(1000 * t));
        return window.sample;
      }, t);
      assert.deepEqual(errors, []);
      assert.ok(sample?.focus > 0);
      return sample;
    }
    async function open(query = '') {
      await page.goto(new URL('gallery.html?scene=shrine' + query, origin).href);
      await page.waitForFunction(() => window.queue.length, null, { polling: 50 });
      return frame(0);
    }
    const ui = page.locator('.mn1-ui'),
      auto = ui.locator('.auto-camera input');
    const front = await open();
    await ui.waitFor();
    assert.deepEqual(await ui.locator('table th').allTextContents(), [
      'タップ',
      '長押し',
      'ドラッグ',
      'ピンチ',
    ]);
    assert.equal(await ui.locator('[title], .hint').count(), 0);
    await press('p');
    assert.equal(await page.evaluate(() => document.body.innerText.trim()), '');
    assert.deepEqual((await frame(12)).eye, front.eye);
    await press('p');
    await ui.waitFor();
    assert.equal(await ui.locator('details').count(), 1);
    assert.equal(await ui.locator('input').count(), 2);
    assert.equal(await auto.isChecked(), false);
    await auto.check({ force: true });
    await press('p');
    await ui.waitFor({ state: 'hidden' });
    const climb = await frame(44);
    assert.ok(climb.eye[2] < -2);
    await press('a');
    assert.deepEqual((await frame(64)).eye, climb.eye);
    await press('a');
    const further = await frame(65);
    assert.ok(further.eye[2] < climb.eye[2] && further.eye[2] > climb.eye[2] - 0.3);
    await press('Space');
    assert.deepEqual(await frame(72), further);
    await press('Space');
    assert.deepEqual(await frame(73), further);
    await open();
    assert.ok((await frame(124)).eye[2] < -24);
    assert.ok((await frame(240)).eye[2] > -16);
    const end = await frame(360);
    assert.ok(Math.hypot(...end.eye.map((v, i) => v - front.eye[i])) < 1e-6);
    await page.mouse.move(120, 220);
    await page.mouse.down();
    await page.mouse.move(160, 220);
    await page.mouse.up();
    const orbit = await frame(390);
    assert.notDeepEqual(orbit.eye, end.eye);
    assert.deepEqual((await frame(410)).eye, orbit.eye);
    await press('1');
    assert.deepEqual((await frame(420)).eye, front.eye);
    await open('&camera=fixed');
    assert.deepEqual((await frame(53)).eye, front.eye);
    await open('&camera=auto');
    assert.ok((await frame(7)).eye[2] < front.eye[2] - 0.4);
    await press('a');
    await open();
    assert.deepEqual((await frame(15)).eye, front.eye);
    for (const scene of ['lantern', 'torii']) {
      await page.goto(new URL('gallery.html?scene=' + scene, origin).href);
      await page.waitForFunction(() => window.queue.length, null, { polling: 50 });
      const start = await frame(0);
      assert.notDeepEqual((await frame(10)).eye, start.eye);
      await press('a');
      assert.deepEqual((await frame(11)).eye, (await frame(20)).eye);
    }

    // Only an explicit measurement link stores timing, without an overlay.
    assert.equal(await page.evaluate(() => localStorage.getItem('elf.frameLog')), null);
    await open('&measure=1');
    await frame(30);
    await frame(60);
    assert.equal(await page.evaluate(() => document.body.innerText.trim()), '');
    await page.goto(new URL('measure.html', origin).href);
    assert.equal(await page.locator('tbody tr').count(), 1);
    assert.match(await page.locator('tbody').innerText(), /30000 ms/);
    await page.evaluate(async () => {
      const { frameLog } = await import('./viewer/measure.js');
      const measure = frameLog('test');
      const size = { width: 3840, height: 2160 };
      measure(0, 'preview', size);
      measure(35, 'preview', size);
      measure(1, 'stereo', size);
      measure(35, 'stereo', size);
      measure(0, 'stereo', size);
      if (JSON.parse(localStorage.getItem('elf.frameLog')).length) throw Error('Mixed modes');
      for (let i = 0; i < 13 * 3000; i++) measure(0.02, 'stereo', size);
      const rows = JSON.parse(localStorage.getItem('elf.frameLog'));
      if (rows.length !== 12 || rows.some((r) => r.fps !== 50 || r.p95 !== 20))
        throw Error('Frame intervals');
    });

    // Use a touch-only browser without Web Serial. No keyboard or setup URL.
    await page.addInitScript(() => Object.defineProperty(navigator, 'serial', { value: undefined }));
    const start = await open();
    const session = await page.context().newCDPSession(page);
    for (const [type, spread] of [
      ['touchStart', 30],
      ['touchMove', 68],
      ['touchEnd', 0],
    ]) {
      await session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: spread
          ? [
              { x: 160 - spread, y: 280, id: 1 },
              { x: 160 + spread, y: 280, id: 2 },
            ]
          : [],
      });
    }
    assert.ok((await frame(1)).focus < start.focus, 'Pinch should zoom in');
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: 160, y: 320 }],
    });
    await ui.waitFor({ timeout: 4000 });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    assert.equal(await ui.locator('input').count(), 1);
    assert.equal(await ui.locator('button').count(), 1);
    await auto.tap({ force: true });
    await ui.locator('button.close').tap({ force: true });
    assert.ok((await frame(31)).eye[2] < -1);
    assert.equal(await ui.isVisible(), false);
    assert.deepEqual(errors, []);
    console.log(
      'Fixed, auto, stop/resume, pause, orbit, preference, URL overrides, 360 s loop and touch OK'
    );
  } finally {
    await browser.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
