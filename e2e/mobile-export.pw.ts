import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { openMobileEditor } from './helpers/export';
import { probeMp4 } from './helpers/mp4';

test('mobile export can be cancelled and renamed without losing the edit', async ({ page }, testInfo) => {
  await openMobileEditor(page);
  const make = page.getByRole('button', { name: '製作影片', exact: true });
  const sheet = page.getByRole('dialog');
  const name = sheet.getByRole('textbox');
  const quality = sheet.getByRole('combobox');
  const start = sheet.getByRole('button', { name: /開始匯出|開始製作/ });
  await make.click();
  await expect(quality).toHaveValue('2160');
  await expect(sheet.locator('#export-estimate')).toHaveText(/預估碼率 35.\d Mbps.*約 .*–.* MB/);
  await expect(sheet.locator('#export-estimate')).toContainText('實際大小依影片內容而異');
  await name.fill('夏日回憶');
  await quality.selectOption('1080');
  await expect(sheet.locator('#export-estimate')).toContainText('12.');
  await withExport(page, () => start.click());
  await expect(page.getByRole('progressbar')).toBeVisible();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByRole('button', { name: '15 張照片', exact: true })).toBeVisible();
  await make.click();
  await expect(name).toHaveValue('夏日回憶');
  await expect(quality).toHaveValue('1080');
  await name.fill('海邊散步.mp4');
  await quality.selectOption('720');
  await withExport(page, () => start.click());
  const link = page.getByRole('link', { name: '下載影片檔' });
  await expect(link).toBeVisible({ timeout: 90_000 });
  const waiting = page.waitForEvent('download');
  await link.click();
  const download = await waiting;
  expect(download.suggestedFilename()).toBe('海邊散步.mp4');
  const file = testInfo.outputPath('renamed.mp4');
  await download.saveAs(file);
  const video = await probeMp4(await readFile(file));
  expect([video.width, video.height].sort((a, b) => a - b)).toEqual([720, 1280]);
});

async function waitForDraftFields(page: Page, expected: { count: number; templateId?: string; exportQuality?: number }) {
  await expect.poll(() => page.evaluate((target) => new Promise<boolean>((resolve, reject) => {
    const open = indexedDB.open('pw1');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction('projects').objectStore('projects').getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result.some(project =>
        project.draft &&
        project.photos.length === target.count &&
        (target.templateId === undefined || project.templateId === target.templateId) &&
        (target.exportQuality === undefined || project.exportQuality === target.exportQuality),
      ));
      db.close();
    };
  }), expected), { timeout: 20_000 }).toBe(true);
}

test('a reload during encoding returns to the saved edit with its media', async ({ page }) => {
  await openMobileEditor(page);
  const make = page.getByRole('button', { name: '製作影片', exact: true });
  await make.click();
  const sheet = page.getByRole('dialog', { name: '匯出設定' });
  await expect(sheet.getByRole('combobox')).toHaveValue('2160');
  await sheet.getByRole('combobox').selectOption('1080');
  await withExport(page, () => sheet.getByRole('button', { name: '開始匯出' }).click());
  await expect(page.getByRole('progressbar')).toBeVisible();
  await waitForDraftFields(page, { count: 15, exportQuality: 1080 });
  await page.reload();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'shibuya-night', { timeout: 20_000 });
  await expect(page.getByRole('button', { name: '15 張照片', exact: true })).toBeVisible();
  await expect(make).toBeEnabled();
  await expect(page.getByRole('combobox', { name: '匯出畫質' })).toHaveValue('1080');
});

test('per-draft export quality survives template switches, reload, draft resume, and defaults legacy drafts to 4K', async ({ page }) => {
  await openMobileEditor(page);
  const qualityPicker = page.getByRole('combobox', { name: '匯出畫質' });
  await expect(qualityPicker).toHaveValue('2160');

  // Switch quality to 1080p, switch template, and verify quality stays 1080p.
  await qualityPicker.selectOption('1080');
  await expect(qualityPicker).toHaveValue('1080');
  await page.getByRole('button', { name: '模板與配樂', exact: true }).click();
  await page.locator('[role="group"][aria-label="模板"] button[data-template-id="love-film"]').click();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'love-film');
  await expect(qualityPicker).toHaveValue('1080');

  // Reload and confirm draft restores both template and 1080p quality.
  await waitForDraftFields(page, { count: 15, templateId: 'love-film', exportQuality: 1080 });
  await page.reload();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'love-film', { timeout: 20_000 });
  await expect(qualityPicker).toHaveValue('1080');

  // Save draft, leave to Drafts tab, and resume -> still 1080p.
  await page.getByRole('button', { name: '回上一頁' }).click();
  await page.getByRole('alertdialog', { name: '回首頁？' }).getByRole('button', { name: '儲存草稿' }).click();
  await expect(page.getByTestId('active-draft-card')).toBeVisible();
  await page.getByRole('button', { name: '繼續編輯' }).click();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'love-film', { timeout: 20_000 });
  await expect(qualityPicker).toHaveValue('1080');

  // Simulate a legacy draft missing `exportQuality` in IndexedDB -> must fall back to 4K (2160).
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('pw1');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const tx = open.result.transaction('projects', 'readwrite');
          const store = tx.objectStore('projects');
          const req = store.get('__recap_studio_local_draft__');
          req.onsuccess = () => {
            const draft = req.result;
            if (draft) {
              delete draft.exportQuality;
              store.put(draft);
            }
          };
          tx.oncomplete = () => { open.result.close(); resolve(); };
          tx.onerror = () => { open.result.close(); reject(tx.error); };
        };
      }),
  );
  await page.reload();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'love-film', { timeout: 20_000 });
  await expect(qualityPicker).toHaveValue('2160');
});
import { withExport } from './helpers/with-export';
