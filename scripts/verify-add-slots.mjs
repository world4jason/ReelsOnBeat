import { verificationUrl } from './verification/studio.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const verificationPage = await verificationUrl();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, isMobile: width < 500, hasTouch: width < 500 });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const button = name => page.getByRole('button', { name, exact: true });
    const add = n => button(`從第 ${n} 張開始新增素材，可多選`);
    const remove = n => button(`刪除第 ${n} 個素材`);
    const load = async (trigger, start, count) => {
      const chooser = page.waitForEvent('filechooser');
      await trigger.click();
      const picker = await chooser;
      assert.ok(picker.isMultiple());
      await picker.setFiles(Array.from({ length: count }, (_, i) => ({
        name: 'Test-' + (i + start) + '.webp', mimeType: 'image/webp',
        buffer: readFileSync('public/samples/' + String((start + i - 1) % 12 + 1).padStart(2, '0') + '.webp'),
      })));
      await add(start + count).waitFor();
    };
    await page.goto(verificationPage);
    await page.locator('[data-testid=template-card][data-id=month-book]').getByRole('button').first().click();
    await load(page.getByRole('dialog').getByRole('button', { name: /選(?:照片|素材)/ }), 1, 12);
    const duration = () => page.getByTestId('cut-length').getAttribute('data-frames').then(Number);
    const original = await duration();
    assert.equal(await remove(12).count(), 0);
    await load(add(13), 13, 3);
    await page.waitForTimeout(300);
    assert.ok(await duration() > original);
    assert.equal(await remove(12).count(), 0);
    for (const n of [13, 14, 15]) await remove(n).waitFor();
    const shot = width > 950 ? page.getByRole('region', { name: '時間軸' }) : page.getByRole('region', { name: '替換素材' });
    await shot.screenshot({ path: 'work/slots-' + width + '.png' });
    await remove(14).click();
    await add(15).waitFor();
    await remove(14).click();
    await add(14).waitFor();
    await remove(13).click();
    await add(13).waitFor();
    assert.equal(await duration(), original);
    assert.equal(await page.getByRole('button', { name: /^刪除第/ }).count(), 0);
    assert.equal(await button('製作影片').isEnabled(), true);
    assert.deepEqual(errors, []);
    console.log(width, '12 → 15 → 12, original frames', original);
    await page.close();
  }
} finally {
  await browser.close();
}
