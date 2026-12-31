const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const origin = new URL(process.env.BASE || 'http://localhost:8000/');

async function check() {
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const failures = [];
    page.on('pageerror', (e) => failures.push(e.message));
    page.on('response', (r) => {
      if (!r.ok() && r.status() !== 304) failures.push(r.url());
    });
    await page.goto(origin.href);
    const links = page.locator('main a');
    assert.equal(await links.count(), 3);
    assert.equal(await page.evaluate(() => document.body.innerText.trim()), '');
    assert.ok(
      await page.evaluate(() => Array.from(document.images).every((image) => image.naturalWidth))
    );
    assert.equal(
      await page.evaluate(() =>
        performance.getEntriesByType('resource').some((r) => r.name.endsWith('.glb'))
      ),
      false
    );

    for (const target of ['hearth', 'shrine', 'ripple']) {
      await page.locator('main a[href*="' + target + '"]').tap();
      await page.locator('.viewer-tools').waitFor({ state: 'attached' });
      if (target !== 'ripple') await page.keyboard.press('Space');
      await page.touchscreen.tap(180, 400);
      await page.locator('.viewer-tools button').tap();
      await page.locator('.scene-links').waitFor();
      if (target === 'shrine') {
        await page.locator('.scene-links a[href*="torii"]').tap();
        await page.waitForURL(/scene=torii/);
        await page.locator('.viewer-tools').waitFor({ state: 'attached' });
        await page.keyboard.press('p');
        await page.locator('.scene-links a[href*="lantern"]').tap();
        await page.waitForURL(/scene=lantern/);
        await page.locator('.viewer-tools').waitFor({ state: 'attached' });
        await page.keyboard.press('p');
      }
      await page.locator('.scene-links a[href="./"]').tap();
      await page.waitForURL(origin.href);
    }
    assert.deepEqual(failures, []);
    console.log('Gallery, settings, scene links and return navigation OK');
  } finally {
    await browser.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
