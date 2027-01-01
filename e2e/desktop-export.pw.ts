import { expect, test, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { makeMany } from './fixtures/photos';
import { probeMp4 } from './helpers/mp4';

test.setTimeout(330_000);

test.use({ viewport: { width: 1440, height: 900 }, isMobile: false });

async function openDesktopEditor(page: Page) {
  await page.goto('/zh-tw');
  await page.locator('[data-testid="template-card"][data-id="shibuya-night"]').getByRole('button').first().click();
  const photos = await makeMany(page, 15);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog', { name: '澀谷之夜', exact: true }).getByRole('button', { name: '選取照片或影片', exact: true }).click();
  await (await chooser).setFiles(photos);
  await expect(page.getByRole('button', { name: '製作影片', exact: true })).toBeEnabled();
}

test('a new desktop edit exports 4K without changing the quality', async ({ page }, testInfo) => {
  await openDesktopEditor(page);
  await expect(page.getByRole('combobox', { name: '匯出畫質', exact: true })).toHaveValue('2160');
  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  await withExport(page, () => page.getByRole('dialog', { name: '匯出設定' }).getByRole('button', { name: '開始匯出' }).click());
  const link = page.getByRole('link', { name: '下載影片檔' });
  await expect(link).toBeVisible({ timeout: 300_000 });
  const waiting = page.waitForEvent('download');
  await link.click();
  const file = testInfo.outputPath('desktop-4k.mp4');
  await (await waiting).saveAs(file);
  const video = await probeMp4(await readFile(file));
  expect([video.width, video.height].sort((a, b) => a - b)).toEqual([2160, 3840]);
});

test('a desktop without 4K encoding can still open the editor and choose 1080p', async ({ page }) => {
  await page.addInitScript(() => {
    const supported = VideoEncoder.isConfigSupported.bind(VideoEncoder);
    VideoEncoder.isConfigSupported = async (config) =>
      Math.min(config.width, config.height) >= 2160 ? { supported: false, config } : supported(config);
  });
  await openDesktopEditor(page);
  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  await withExport(page, () => page.getByRole('dialog', { name: '匯出設定' }).getByRole('button', { name: '開始匯出' }).click());
  const alert = page.getByRole('alertdialog');
  await expect(alert).toContainText('這個瀏覽器做不了 4K 影片');
  await alert.getByRole('button', { name: '關閉', exact: true }).click();
  await expect(alert).toHaveCount(0);
  // The browser's own Back button still asks before leaving.
  await page.goBack();
  await expect(alert).toContainText('回首頁？');
  await alert.getByRole('button', { name: '繼續編輯', exact: true }).click();
  await page.getByRole('combobox', { name: '匯出畫質', exact: true }).selectOption('1080');
  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  await withExport(page, () => page.getByRole('dialog', { name: '匯出設定' }).getByRole('button', { name: '開始匯出' }).click());
  await expect(page.getByText(/^成品 1080p .*平均總碼率/)).toBeVisible({ timeout: 300_000 });
});
import { withExport } from './helpers/with-export';
