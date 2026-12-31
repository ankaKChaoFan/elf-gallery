const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const origin = new URL(process.env.BASE || 'http://localhost:8000/');

async function check() {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const display = await browser.newPage({ viewport: { width: 3840, height: 2160 } });
    await display.goto(origin.href);
    await display.waitForSelector('main');
    const areas = await display.locator('main a, .settings-button').evaluateAll((list) =>
      list.map((a) => {
        const { left, right, top, bottom } = a.getBoundingClientRect();
        return left >= 1380 && right <= 2460 && top >= 0 && bottom <= 2160;
      })
    );
    assert.equal(areas.length, 4);
    assert.ok(areas.every(Boolean), 'All items must fit inside the MN1 aperture');
    await display.keyboard.press('ArrowDown');
    assert.equal(await display.locator(':focus').getAttribute('data-scene'), 'shrine');
    await display.keyboard.press('p');
    await display.locator('.layout select').selectOption('wide');
    assert.equal((await display.locator('main').boundingBox()).width, 3840);
    await display.locator('.layout select').selectOption('auto');
    assert.equal((await display.locator('main').boundingBox()).width, 1080);
    await display.close();

    const page = await browser.newPage({ viewport: { width: 360, height: 720 }, hasTouch: true });
    const failures = [];
    page.on('pageerror', (e) => failures.push(e.message));
    page.on('response', (r) => {
      if (!r.ok() && r.status() !== 304) failures.push(r.url());
    });
    // Stand in for the serial device, keeping the actual UI, driver and browser fullscreen.
    await page.route('**/viewer/navigation.js', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(
        'const driver = await createDriver();',
        `
        const driver = await createDriver();
        window.connections = 0;
        Object.defineProperty(driver,'connected',{get:()=>window.connections>0});
        driver.connect = async () => { window.connections++; };
        driver.disconnect = async () => { window.connections--; };
      `
      );
      await route.fulfill({ response, body });
    });
    await page.goto(origin.href);
    await page.waitForSelector('main');
    const links = page.locator('main a');
    assert.equal(await links.count(), 3);
    await page.waitForFunction(() =>
      [...document.images].filter((i) => i.src).every((i) => i.naturalWidth)
    );
    assert.equal(
      await page.evaluate(() =>
        performance.getEntriesByType('resource').some((r) => r.name.endsWith('.glb'))
      ),
      false
    );
    await page.keyboard.press('c');
    await page.getByText('接続済み', { exact: true }).waitFor();
    await page.keyboard.press('m');
    await page.waitForFunction(() => !!document.fullscreenElement);
    await page.keyboard.press('p');
    const ui = page.locator('.mn1-ui');
    const ready = async () => {
      await page.waitForSelector('canvas');
      await page.locator('.cover').waitFor({ state: 'hidden' });
      await page.keyboard.press('Space');
    };
    for (const target of ['hearth', 'shrine', 'ripple']) {
      await page.locator('main a[data-scene="' + target + '"]').tap();
      await ready();
      if (target === 'hearth') {
        assert.equal(await ui.isVisible(), true);
        await page.keyboard.press('p');
      }
      assert.equal(await ui.isVisible(), false);
      await page.touchscreen.tap(180, 400);
      await page.locator('.viewer-tools button').tap();
      await page.locator('.scene-links').waitFor();
      if (target === 'shrine') {
        for (const part of ['torii', 'lantern']) {
          await page.locator('.scene-links a[href*="' + part + '"]').tap();
          await page.waitForURL(new RegExp('scene=' + part));
          await ready();
          await page.keyboard.press('p');
        }
      }
      if (target === 'ripple') assert.equal(await ui.locator('.scene-options details').count(), 3);
      await page.locator('.scene-links a[href="./"]').tap();
      await page.waitForURL(origin.href);
      assert.equal(await page.locator('canvas').count(), 0);
      assert.equal(await page.locator('.last').getAttribute('data-scene'), target);
      assert.ok(await page.evaluate(() => window.connections === 1 && !!document.fullscreenElement));
    }
    await page.goBack();
    await page.locator('canvas').waitFor();
    await page.goForward();
    await page.locator('main').waitFor();
    assert.deepEqual(failures, []);
    console.log('MN1 aperture, layout, settings, scene switching, fullscreen and history OK');
  } finally {
    await browser.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
