import { expect, test } from '@playwright/test';
import { makeMany, PHOTOS, pickPhotos } from './fixtures/photos';

test('photo originals stay available in a saved draft', async ({ page }) => {
  await page.goto('/zh-tw');
  await pickPhotos(page, await makeMany(page, 6, PHOTOS), /選取照片或影片|從相簿選照片/);
  await expect(page.getByRole('button', { name: '6 張照片', exact: true })).toBeEnabled();

  await page.getByRole('button', { name: '回上一頁' }).click();
  const exit = page.getByRole('alertdialog', { name: '回首頁？' });
  await exit.getByRole('button', { name: '儲存草稿' }).click();
  await expect(exit).toHaveCount(0, { timeout: 90_000 });

  const source = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('pw1');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const project = await new Promise<{ photos: { id: string }[] }>((resolve, reject) => {
        const request = db.transaction('projects').objectStore('projects').get('__recap_studio_local_draft__');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const row = await new Promise<{ large: Blob | ArrayBuffer; originalStill?: Blob | ArrayBuffer; originalStillType?: string }>((resolve, reject) => {
        const request = db.transaction('photos').objectStore('photos').get(['__recap_studio_local_draft__', project.photos[0]!.id]);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      if (!row.originalStill) return null;
      const original = row.originalStill instanceof Blob
        ? row.originalStill
        : new Blob([row.originalStill], { type: row.originalStillType || 'image/jpeg' });
      const bitmap = await createImageBitmap(original);
      const dimensions = [bitmap.width, bitmap.height];
      bitmap.close();
      const large = row.large instanceof Blob ? row.large : new Blob([row.large], { type: 'image/jpeg' });
      const largeBitmap = await createImageBitmap(large);
      const largeDimensions = [largeBitmap.width, largeBitmap.height];
      largeBitmap.close();
      return { dimensions, largeDimensions };
    } finally {
      db.close();
    }
  });
  expect(source).toEqual({ dimensions: [4032, 3024], largeDimensions: [1600, 1200] });
});
