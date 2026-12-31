// Use the actual camera, vertex code and controls. No serial hardware required.
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict'),
  fs = require('node:fs');
const origin = process.env.BASE || 'http://localhost:8000/';
async function check() {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 400, height: 800 } });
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
          'display.render(world, camera, focus);',
          'display.render(world, camera, focus);window.probe={renderer,world,camera,focus,stereo,update};'
        ),
      })
    );
    await page.goto(new URL('gallery.html?scene=shrine&view=1&still&setup=1&event=ray', origin).href);
    await page.waitForFunction(() => window.probe && document.querySelector('.shrine-depth input'));
    const level = page.locator('.shrine-depth input');
    assert.equal(await level.inputValue(), '3');
    await page.keyboard.press('p');
    await page.waitForFunction(() => document.querySelector('.mn1-ui').hidden);
    const result = await page.evaluate(async () => {
      const T = await import('./vendor/three.module.min.js');
      const { alignEye } = await import('./viewer/display.js');
      const { depthVertex } = await import('./scenes/shrine/depth.js');
      const { renderer, world, camera, focus, stereo, update } = probe;
      const eyes = [-31.5, 31.5].map((x) => ({ x, y: 0, z: 380 }));
      const frame = { view: { eyes, routing: true }, mode: 'stereo' };
      const shift = world.children.find((o) => o.isPoints).material.uniforms.seaShift;
      const distances = [1, 3.3, 7, 15, 33];
      const test = new T.Scene(),
        geo = new T.BufferGeometry();
      const points = distances.map((z, i) =>
        new T.Vector3(0, (i - 2) * 0.31 * z, -z).applyMatrix4(camera.matrixWorld)
      );
      geo.setFromPoints(points);
      test.add(
        new T.Points(
          geo,
          new T.ShaderMaterial({
            uniforms: { seaShift: shift },
            vertexShader:
              depthVertex +
              `
          void main(){
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            seaDepth(gl_Position,gl_Position.w);
            gl_PointSize=3.;
          }`,
            fragmentShader: 'void main(){gl_FragColor=vec4(1.);}',
          })
        )
      );
      const w = 1080,
        h = 120;
      const target = new T.WebGLRenderTarget(w, h);
      function measure() {
        const x = eyes.map((p, i) => {
          const eye = camera.clone();
          alignEye(eye, camera, p, focus);
          stereo.eye(frame, i, w);
          renderer.setRenderTarget(target);
          renderer.render(test, eye);
          const data = new Uint8Array(w * h * 4);
          renderer.readRenderTargetPixels(target, 0, 0, w, h, data);
          return points.map((v) => {
            const y = Math.floor(((v.clone().project(eye).y + 1) * h) / 2);
            let sum = 0,
              count = 0;
            for (let j = 0; j < w; j++)
              if (data[(y * w + j) * 4]) {
                count++;
                sum += j;
              }
            if (count !== 3) throw Error('Missing test point');
            return sum / count;
          });
        });
        stereo.reset();
        renderer.setRenderTarget(null);
        return x[1].map((value, i) => value - x[0][i]);
      }
      const enhanced = measure();
      stereo.key('d');
      const previous = measure();
      stereo.key('d');
      frame.view.routing = null;
      const flat = measure();
      frame.view.routing = true;
      update(8, 'day');
      const pair = eyes.map((p, i) => {
        const eye = camera.clone();
        alignEye(eye, camera, p, focus);
        stereo.eye(frame, i, w);
        renderer.render(world, eye);
        return renderer.domElement.toDataURL();
      });
      stereo.reset();
      target.dispose();
      return { previous, enhanced, flat, pair };
    });
    const { previous, enhanced, flat, pair } = result;
    console.log({ previous, enhanced, flat });
    assert.deepEqual(previous, flat);
    assert.ok(Math.abs(enhanced[0] - previous[0]) <= 2);
    assert.ok(enhanced[4] - enhanced[2] > 3 * (previous[4] - previous[2]));
    assert.notEqual(pair[0], pair[1]);
    if (process.env.PAIR)
      pair.forEach((data, i) =>
        fs.writeFileSync(process.env.PAIR + i + '.png', Buffer.from(data.split(',')[1], 'base64'))
      );
    for (const [key, value] of [
      ['ArrowUp', 4],
      ['d', 0],
      ['d', 4],
      ['ArrowDown', 3],
      ['ArrowDown', 2],
    ]) {
      await page.keyboard.press(key);
      assert.equal(await level.inputValue(), String(value));
    }
    await page.reload();
    await level.waitFor();
    assert.equal(await level.inputValue(), '2');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
