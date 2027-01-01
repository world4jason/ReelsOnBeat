import { expect, test } from '@playwright/test';
import { makeMany } from './fixtures/photos';

async function startTemplateWithPhotos(page: import('@playwright/test').Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/zh-tw');
  await page.locator('[data-testid="template-card"][data-id="photo-dump"]').getByRole('button').first().click();
  const files = await makeMany(page, 14);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /模板選素材|選取照片或影片/ }).click();
  await (await chooser).setFiles(files);
  await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
  await page.setViewportSize({ width: 1365, height: 900 });
}

test('desktop editor explains its sections, media order and fixed soundtrack', async ({ page }) => {
  await startTemplateWithPhotos(page);

  const sections = page.getByRole('navigation', { name: '編輯區' });
  await expect(sections).toBeVisible();
  await expect(page.getByRole('heading', { name: '文字', exact: true })).toBeVisible();
  await expect(page.getByText('這些文字會顯示在影片畫面上，位置依模板設計。')).toBeVisible();
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue('友情');
  await expect(page.getByRole('region', { name: '替換素材' }).getByText('14 個素材', { exact: true })).toBeVisible();
  await expect(page.getByText('拖曳素材可調整順序 · 一次選取多張素材替換', { exact: true })).toBeVisible();

  await sections.getByRole('button', { name: '模板', exact: true }).click();
  await expect(page.locator('#editor-template-section')).toBeInViewport();
  await sections.getByRole('button', { name: '配樂', exact: true }).click();
  await expect(page.locator('#editor-music-section')).toBeInViewport();
  await expect(page.getByText('此模板固定配樂', { exact: true })).toBeVisible();
  const musicToggle = page.getByRole('button', { name: '配樂：開', exact: true });
  await expect(musicToggle).toHaveAttribute('aria-pressed', 'true');
  await musicToggle.click();
  await expect(page.getByRole('button', { name: '配樂：關', exact: true })).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('button', { name: '時間軸', exact: true }).click();
  await expect(page.getByText('這裡顯示剪輯時間；要替換或排序素材，返回素材網格。')).toBeVisible();
  await expect(page.getByRole('button', { name: '返回素材排序', exact: true })).toBeVisible();
});

test('switching templates keeps edited text and explains template-specific fields', async ({ page }) => {
  await startTemplateWithPhotos(page);

  const title = page.getByRole('textbox', { name: '標題', exact: true });
  await title.fill('我的回憶');
  await title.press('Tab');
  await page.locator('button[data-template-id="end-roll"]').click();
  await expect(page.getByRole('status').filter({ hasText: '已切換模板。文字欄位依模板而不同' })).toBeVisible();
  await page.locator('button[data-template-id="photo-dump"]').click();
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue('我的回憶');
});
