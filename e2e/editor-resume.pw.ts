import { waitForDraft } from './helpers/draft';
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
  await pickPhotos(page, photos, /用來年呼喚模板選(?:素材|照片)/);
  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'calling');
  await expect(page.getByRole('button', { name: '製作影片', exact: true })).toBeEnabled();
  expect(await previews.jsonValue()).toEqual(['calling']);
  await page.getByRole('combobox', { name: '匯出畫質' }).selectOption('2160');
  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  await expect(page.getByTestId('export-preview-warning')).toContainText('4K');
  await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click();

  // Force a fresh document after the draft has committed, even with a back/forward cache.
  await waitForDraft(page, 61);
  await page.reload();
  await expect(canvas).toHaveAttribute('data-template', 'calling');
  await expect(page.getByRole('button', { name: /^調整[ ]*第 61 個素材[ ]*構圖$/ })).toBeAttached();
});
