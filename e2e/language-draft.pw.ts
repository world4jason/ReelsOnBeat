import { expect, test } from '@playwright/test';
import { makeMany, pickPhotos } from './fixtures/photos';
import { waitForDraft } from './helpers/draft';

test('changing page language keeps a saved draft ready to resume', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/zh-tw');
  const files = await makeMany(page, 6);
  await pickPhotos(page, files);
  await expect(page.getByTestId('preview-canvas')).toBeVisible({ timeout: 15_000 });
  await page.locator('button[data-template-id="photo-dump"]').click();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'photo-dump');

  const title = page.getByRole('textbox', { name: '標題', exact: true });
  await title.fill('語言切換測試');
  await title.press('Tab');

  const tiles = page.locator('article[data-photo-index]');
  const firstPhoto = await tiles.first().locator('img').getAttribute('src');
  const first = tiles.first().locator('button').first();
  await first.focus();
  await page.keyboard.press('Space');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('移到第 1 個位置', { exact: true })).toBeAttached();
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await page.keyboard.press('ArrowRight');
  await expect(page.getByText('移到第 2 個位置', { exact: true })).toBeAttached();
  await page.keyboard.press('Space');
  await expect(tiles.nth(1).locator('img')).toHaveAttribute('src', firstPhoto!);

  await waitForDraft(page, 6);
  const savedOrder = await page.evaluate(() => new Promise<string[]>((resolve, reject) => {
    const opening = indexedDB.open('pw1');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const request = db.transaction('projects').objectStore('projects').get('__recap_studio_local_draft__');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const project = request.result as { photos?: { name: string }[] } | undefined;
        db.close();
        resolve(project?.photos?.map(photo => photo.name) ?? []);
      };
    };
  }));
  expect(savedOrder).toHaveLength(6);
  expect(savedOrder[0]).toBe(files[1]?.name);
  expect(savedOrder[1]).toBe(files[0]?.name);

  await page.getByRole('button', { name: '回上一頁' }).click();
  await page.getByRole('alertdialog', { name: '回首頁？' }).getByRole('button', { name: '儲存草稿' }).click();
  await expect(page.getByTestId('active-draft-card')).toBeVisible();

  const language = page.getByRole('navigation', { name: '語言' });
  await language.getByRole('button', { name: '繁體中文', expanded: false }).click();
  await language.getByRole('button', { name: 'English', exact: true }).click();
  await expect(page).toHaveURL(/\/en(?:#drafts)?$/);

  await page.getByTestId('desktop-tab-drafts').click();
  const draft = page.getByTestId('active-draft-card');
  await expect(draft).toBeVisible();
  await expect(draft).toContainText('Photo Dump');
  await draft.getByRole('button', { name: 'Resume editing' }).click();

  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'photo-dump');
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('語言切換測試');
  const restoredOrder = await page.evaluate(() => new Promise<string[]>((resolve, reject) => {
    const opening = indexedDB.open('pw1');
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const request = db.transaction('projects').objectStore('projects').get('__recap_studio_local_draft__');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const project = request.result as { photos?: { name: string }[] } | undefined;
        db.close();
        resolve(project?.photos?.map(photo => photo.name) ?? []);
      };
    };
  }));
  expect(restoredOrder).toEqual(savedOrder);
  await expect(page.locator('article[data-photo-index]')).toHaveCount(6);
});
