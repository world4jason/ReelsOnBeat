import { expect, test, type Page } from '@playwright/test';
import { makeMany } from './fixtures/photos';

test.use({ viewport: { width: 1440, height: 900 }, isMobile: false });

async function openTemplate(page: Page, id: string, count: number) {
  await page.goto('/zh-tw');
  await page.locator(`[data-testid="template-card"][data-id="${id}"]`).getByRole('button').first().click();
  const files = await makeMany(page, count);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: '選取照片或影片', exact: true }).click();
  await (await chooser).setFiles(files);
  await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', id);
}

test('Portal keeps surplus items editable until only the 27 scheduled slots remain', async ({ page }) => {
  await openTemplate(page, 'portal', 30);
  const tiles = page.locator('article[data-photo-index]');
  const remove = tiles.getByRole('button', { name: /刪除第/ });
  for (let count = 30; count > 27; count--) {
    await expect(tiles).toHaveCount(count);
    await expect(remove).toHaveCount(count);
    await remove.first().click();
  }
  await expect(tiles).toHaveCount(27);
  await expect(remove).toHaveCount(0);
});

test('an unsupported 4K export offers 1080p and keeps the picker in sync', async ({ page }) => {
  await page.addInitScript(() => {
    const check = VideoEncoder.isConfigSupported.bind(VideoEncoder);
    VideoEncoder.isConfigSupported = config =>
      Math.min(config.width, config.height) >= 2160 ? Promise.resolve({ supported: false, config }) : check(config);
  });
  await openTemplate(page, 'love-film', 18);
  const picker = page.getByRole('combobox', { name: '匯出畫質' });
  await picker.selectOption('2160');
  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  await withExport(page, () => page.getByRole('dialog', { name: '匯出設定' }).getByRole('button', { name: '開始匯出' }).click());
  await withExport(page, () => page.getByRole('alertdialog').getByRole('button', { name: /1080p/ }).click());
  await expect(page.getByRole('link', { name: '下載影片檔' })).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText(/^成品 1080p .*平均總碼率/)).toBeVisible();
});
import { withExport } from './helpers/with-export';
