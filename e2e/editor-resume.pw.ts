import { expect, test } from '@playwright/test';
import { makeMany, pickPhotos } from './fixtures/photos';

test('來年呼喚 retains the chosen template from the first preview through a reload', async ({ page }) => {
  await page.goto('/zh-tw');
  const photos = await makeMany(page, 61);
  await page.locator('[data-testid="template-card"][data-id="calling"]').getByRole('button').first().click();
  const previews = await page.evaluateHandle(() => {
    const seen: string[] = [];
    new MutationObserver(records => {
      for (const record of records) {
        if (record.target instanceof HTMLCanvasElement && record.target.dataset.testid === 'preview-canvas') {
          for (const id of [record.oldValue, record.target.dataset.template]) {
            if (id && seen.at(-1) !== id) seen.push(id);
          }
        }
      }
    }).observe(document.body, { subtree: true, attributeFilter: ['data-template'], attributeOldValue: true });
    return seen;
  });
  await pickPhotos(page, photos, /用來年呼喚模板選照片/);
  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'calling');
  await expect(page.getByRole('button', { name: '製作影片', exact: true })).toBeEnabled();
  expect(await previews.jsonValue()).toEqual(['calling']);
  await page.getByRole('combobox', { name: '匯出畫質' }).selectOption('2160');
  await expect(page.getByText(/預覽解析度較低.*4K/).filter({visible: true})).toBeVisible();

  // Force a fresh document after the draft has committed, even with a back/forward cache.
  await page.waitForFunction(() => new Promise<boolean>((resolve) => {
    const open = indexedDB.open('pw1');
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction('projects').objectStore('projects').getAll();
      request.onsuccess = () => resolve(request.result.some(project => project.draft && project.photos.length === 61));
      db.close();
    };
  }));
  await page.reload();
  await expect(canvas).toHaveAttribute('data-template', 'calling');
  await expect(page.getByRole('button', { name: '調整第 61 張構圖' })).toBeAttached();
});
