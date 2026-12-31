const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const origin = new URL(process.env.BASE || 'http://localhost:8000/');

async function check(browser, locale) {
  const page = await browser.newPage({ locale, viewport: { width: 390, height: 780 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(10000);
  // Simulate a busy port below the SDK, including its localized error wrapper.
  await page.addInitScript(() => {
    const port = {
      getInfo: () => ({ usbVendorId: 1356, usbProductId: 4131 }),
      open: async () => {
        throw new DOMException('Device is busy', 'NetworkError');
      },
      close: async () => {},
    };
    let granted = [];
    Object.defineProperty(navigator, 'serial', {
      value: {
        getPorts: async () => granted,
        requestPort: async () => {
          window.prompts.push(document.querySelector('.message').textContent);
          if (window.cancelSelection) throw new DOMException('Cancelled', 'NotFoundError');
          granted.push(port);
          return port;
        },
      },
    });
    window.prompts = [];
    window.cancelSelection = true;
  });
  await page.goto(origin.href);
  const button = page.locator('[data-ui=connect]');
  const text = page.locator('.message');
  await page.locator('.settings-button').click();
  assert.equal(await button.innerText(), '接続');
  await button.click();
  await page.waitForFunction(() => !document.querySelector('[data-ui=connect]').disabled);
  assert.equal(await text.textContent(), 'ポートを2つ選択');
  await page.evaluate(() => {
    window.prompts = [];
    window.cancelSelection = false;
  });
  await button.click();
  await page.getByText('ポートを開けませんでした', { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => window.prompts), [
    'ポートを選択　1/2',
    'もう一方のポートを選択　2/2',
  ]);
  assert.doesNotMatch(await page.locator('body').innerText(), /Device is busy|アプリ|Close other/);
  assert.deepEqual(errors, []);
  await page.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    for (const locale of ['ja-JP', 'en-US']) await check(browser, locale);
    console.log('Port prompts, cancellation and localized SDK failures OK');
  } finally {
    await browser.close();
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
