import { verificationUrl } from './verification/studio.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = await verificationUrl();
const browser = await chromium.launch(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : { channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const button = name => page.getByRole('button', { name, exact: true });
  const timeline = page.getByRole('region', { name: '時間軸', exact: true });
  const ready = async id => {
    await page.locator('[data-testid="preview-canvas"][data-template="' + id + '"]').waitFor();
    await button('製作影片').waitFor();
    assert.ok(await button('製作影片').isEnabled(), id);
  };
  const sample = async id => {
    await page.locator('[data-testid="template-card"][data-id="' + id + '"]').getByRole('button').first().click();
    await button('用範例試編').click();
    await ready(id);
  };
  await page.goto(url);
  const orientation = page.getByLabel('畫面', { exact: true });
  const cards = page.getByTestId('template-card');
  const total = await cards.count();
  await orientation.selectOption('landscape');
  const count = await cards.count();
  assert.ok(count > 0 && count < total);
  await page.getByText('顯示 ' + count + '／' + total + ' 個模板', { exact: true }).waitFor();
  await button('清除篩選').click();
  await sample('sticker');
  await timeline.getByText('Carefree', { exact: true }).waitFor();
  await button('關閉配樂').click();
  assert.doesNotMatch(await timeline.innerText(), /Carefree/);
  await button('恢復配樂').click();
  await button('調整第 1 張構圖').click();
  const crop = page.getByRole('dialog', { name: '調整構圖' });
  await crop.waitFor();
  await page.keyboard.press('Escape');
  await crop.waitFor({ state: 'hidden' });
  await button('永遠微笑').click();
  await ready('keep-smiling');
  const playIcon = button('播放/暫停').locator('[data-icon="play"]');
  const paused = await playIcon.isVisible();
  await page.keyboard.press('Space');
  await playIcon.waitFor({ state: paused ? 'hidden' : 'visible' });
  await page.keyboard.press('Space');
  await playIcon.waitFor({ state: paused ? 'visible' : 'hidden' });
  const missing = await page.getByText(/此版本未附配樂，預覽與匯出/).isVisible();
  assert.equal((await timeline.innerText()).includes('Avicii'), !missing);
  await button('年度電影').click();
  await ready('cinema');
  assert.equal(await button('2026').getAttribute('aria-pressed'), 'true');
  const slider = page.getByLabel('時間軸定位');
  await slider.focus();
  await page.keyboard.press('End');
  await button('終幕名單').click();
  await ready('end-roll');
  await page.waitForFunction(() => {
    const input = document.querySelector('[aria-label="時間軸定位"]');
    return input && Number(input.value) < Number(input.max) / 2;
  }, null, { timeout: 3500 });
  await button('時光門').click();
  await ready('portal');
  await button('拼格').click();
  await ready('mosaic');
  assert.deepEqual(errors, []);
  console.log({ count, total, missing, sample: 'ok' });
} finally {
  await browser.close();
}
