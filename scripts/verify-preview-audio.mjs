import { verificationUrl } from './verification/studio.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';

const url = await verificationUrl();
const browser = await chromium.launch(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : { channel: 'chrome' });
const folder = 'work/preview-check';
await mkdir(folder, { recursive: true });
try {
  for (const phone of [true, false]) {
    const page = await browser.newPage({
      viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 960 },
      isMobile: phone, hasTouch: phone,
    });
    const errors = [];
    const requests = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('request', r => { if (r.url().includes('/audio/')) requests.push(new URL(r.url()).pathname); });
    page.setDefaultTimeout(12000);
    await page.addInitScript(() => {
      const players = new Set();
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function (...args) {
        players.add(this);
        return play.apply(this, args);
      };
      window.audible = () => [...players].filter(el => !el.paused && !el.muted && el.volume > 0 && el.readyState >= 2);
    });
    const dialog = page.getByRole('dialog');
    const button = name => dialog.getByRole('button', { name, exact: true });
    const expectSound = async enabled => {
      await page.waitForFunction(n => window.audible().length === n, Number(enabled));
      if (enabled) {
        const t = await page.evaluate(() => window.audible()[0].currentTime);
        await page.waitForTimeout(400);
        assert.ok(await page.evaluate(() => window.audible()[0].currentTime) > t + .1);
      }
    };
    await page.goto(url);
    const id = phone ? 'cinema' : 'thank-year';
    const card = page.locator('[data-testid=template-card][data-id=' + id + ']').getByRole('button').first();
    await card.waitFor();
    assert.equal(await page.evaluate(() => window.audible().length), 0);
    await card.click();
    await dialog.waitFor();
    await page.waitForTimeout(1200);
    const auto = await page.evaluate(() => window.audible().length);
    if (!auto && await button('播放聲音').isVisible()) await button('播放聲音').click();
    await expectSound(true);
    await page.screenshot({ path: folder + '/' + id + '.jpg' });
    assert.ok(requests.includes(phone ? '/audio/cinema-matched-60.m4a' : '/audio/thank-year-60.m4a'));
    await button('預覽靜音').click();
    await expectSound(false);
    await button('播放聲音').click();
    await expectSound(true);
    if (phone) {
      await page.mouse.move(195, 315);
      await page.mouse.down();
      await page.waitForTimeout(450);
      await expectSound(false);
      await page.mouse.up();
      await expectSound(true);
      await page.touchscreen.tap(310, 380);
    } else {
      await button('暫停預覽').click();
      await expectSound(false);
      await button('播放預覽').click();
      await expectSound(true);
      await dialog.locator('[data-template-index="1"]').click();
    }
    await dialog.getByText('來年呼喚', { exact: true }).first().waitFor();
    await page.waitForTimeout(650);
    await expectSound(true);
    assert.ok(requests.includes('/audio/calling-matched-60.m4a'));
    await button('關閉').click();
    await dialog.waitFor({ state: 'hidden' });
    await expectSound(false);
    await page.waitForTimeout(350);
    assert.equal(await page.evaluate(() => window.audible().length), 0);
    assert.deepEqual(errors, []);
    console.log({ id, auto, requests });
    await page.close();
  }
} finally {
  await browser.close();
}
