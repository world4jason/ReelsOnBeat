import { makeMany, pickPhotos } from '../fixtures/photos';
import { expect, type Page } from '@playwright/test';

export type ExportQuality = 720 | 1080 | 2160;

/** Opens the phone export settings and starts encoding at the requested quality. */
export async function startExport(page: Page, quality: ExportQuality) {
  const viewport = page.viewportSize();
  if (!viewport || viewport.width > 950) {
    const editorQuality = page.getByRole('combobox', { name: '匯出畫質', exact: true });
    if (await editorQuality.isVisible()) await editorQuality.selectOption(String(quality));
    await page.getByRole('button', { name: '製作影片', exact: true }).click();
    return;
  }
  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  const settings = page.getByRole('dialog', { name: '匯出設定', exact: true });
  await expect(settings).toBeVisible();
  await settings.getByRole('combobox', { name: '匯出解析度', exact: true }).selectOption(String(quality));
  await settings.getByRole('button', { name: '開始匯出', exact: true }).click();
}

export async function openMobileEditor(page: Page) {
  await page.goto('/zh-tw');
  await page.locator('[data-testid="template-card"][data-id="shibuya-night"]').getByRole('button').first().click();
  await pickPhotos(page, await makeMany(page, 15), /用澀谷之夜模板選(?:素材|照片)/);
}
