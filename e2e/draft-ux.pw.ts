import { expect, test } from '@playwright/test';
import { makeMany } from './fixtures/photos';

test('draft and history labels stay clear across replacement, media, and leave flows', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/zh-tw');

  const files = await makeMany(page, 6);
  const firstPicker = page.waitForEvent('filechooser');
  await page.getByTestId('desktop-create-btn').click();
  await (await firstPicker).setFiles(files);
  await expect(page.getByTestId('preview-canvas')).toBeVisible({ timeout: 15_000 });

  await page.getByRole('button', { name: '回上一頁' }).click();
  await page.getByRole('alertdialog', { name: '回首頁？' }).getByRole('button', { name: '儲存草稿' }).click();
  const draft = page.getByTestId('active-draft-card');
  await expect(draft).toBeVisible();
  await expect(draft).toContainText('6 個素材');
  await expect(draft).toContainText(/\d{4}.*\d{2}:\d{2}/);
  await expect(page.getByTestId('desktop-tab-badge-drafts')).toHaveText('1');

  const draftTitle = (await draft.locator('h2').innerText()).trim();
  await page.getByRole('link', { name: 'ReelsOnBeat home' }).click();
  await page.getByTestId('desktop-create-btn').click();
  const replaceAlert = page.getByRole('alertdialog');
  await expect(replaceAlert).toContainText(draftTitle);
  await expect(replaceAlert).toContainText('6 個素材');
  await expect(replaceAlert).toContainText('相簿快剪');

  const replacementPicker = page.waitForEvent('filechooser');
  await replaceAlert.getByRole('button', { name: '取代草稿' }).click();
  await (await replacementPicker).setFiles([]);
  await expect(replaceAlert).toHaveCount(0);

  // An empty selection represents canceling the native picker. The same saved draft was already confirmed this session.
  const retryPicker = page.waitForEvent('filechooser');
  await page.getByTestId('desktop-create-btn').click();
  await (await retryPicker).setFiles([]);
  await expect(page.getByRole('alertdialog')).toHaveCount(0);

  await page.getByTestId('desktop-tab-media').click();
  await expect(page.getByText('未完成草稿另有 6 個素材，與這個素材庫分開保存。')).toBeVisible();
  await page.getByRole('button', { name: '繼續編輯草稿' }).click();
  await expect(page.getByTestId('preview-canvas')).toBeVisible();

  await page.getByRole('button', { name: '回上一頁' }).click();
  const leaveAlert = page.getByRole('alertdialog', { name: '回首頁？' });
  await expect(leaveAlert.getByRole('status')).toContainText(/已自動儲存 \d{2}:\d{2}/);
  await expect(leaveAlert.getByRole('button')).toHaveText(['繼續編輯', '儲存草稿', '捨棄']);
  await leaveAlert.getByRole('button', { name: '繼續編輯' }).click();
  await page.getByRole('button', { name: '回上一頁' }).click();
  await page.getByRole('alertdialog', { name: '回首頁？' }).getByRole('button', { name: '儲存草稿' }).click();

  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const opening = indexedDB.open('pw1');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const tx = db.transaction(['projects', 'photos'], 'readwrite');
      const projects = tx.objectStore('projects');
      const photos = tx.objectStore('photos');
      const draftRequest = projects.get('__recap_studio_local_draft__');
      const photosRequest = photos.getAll();
      draftRequest.onerror = () => reject(draftRequest.error);
      photosRequest.onerror = () => reject(photosRequest.error);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
      draftRequest.onsuccess = () => {
        const source = draftRequest.result;
        if (!source) { reject(new Error('Expected a saved local draft')); return; }
        projects.put({
          ...source,
          id: 'history-example-2026',
          draft: false,
          title: '2026',
          updatedAt: new Date(2026, 0, 3, 12, 45).getTime(),
          exportQuality: 1080,
          outputSeconds: 63,
          outputBytes: 31_100_000,
        });
      };
      photosRequest.onsuccess = () => {
        for (const photo of photosRequest.result) {
          if (photo.projectId === '__recap_studio_local_draft__') photos.put({ ...photo, projectId: 'history-example-2026' });
        }
      };
    };
  }));

  await page.reload();
  await page.getByTestId('desktop-tab-drafts').click();
  await expect(page.getByTestId('desktop-tab-badge-drafts')).toHaveText('1');
  const history = page.getByTestId('history-row').filter({ hasText: '2026' });
  await expect(history).toBeVisible();
  await expect(history).toContainText('12:45');
  await expect(history).toContainText('片長 01:03');
  await expect(history).toContainText('31.1 MB');
  await expect(history).toContainText('1080p');
  await expect(history.getByTestId('history-open-project')).toBeVisible();
  await expect(history.getByTestId('history-open-project')).toHaveText('繼續編輯');
  await expect(page.getByText('最多保留 10 支，新作品會取代最舊紀錄')).toBeVisible();
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.getByTestId('mobile-tab-badge-drafts')).toHaveText('1');
  await expect(history.getByTestId('history-open-project')).toBeInViewport();
  await history.getByTestId('history-open-project').click();
  const historyReplaceAlert = page.getByRole('alertdialog');
  await expect(historyReplaceAlert).toBeVisible();
  await historyReplaceAlert.getByRole('button', { name: '取代草稿' }).click();
  await expect(page.getByTestId('preview-canvas')).toBeVisible({ timeout: 15_000 });
});
