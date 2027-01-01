import { expect, test, type Page } from '@playwright/test';
import { makeMany, pickPhotos } from './fixtures/photos';
import { colourClip } from './helpers/mp4';
import { waitForDraft } from './helpers/draft';

async function openMixedClipEditor(page: Page) {
  await page.goto('/zh-tw');
  const homeCard = page.locator('[data-testid="template-card"][data-id="shibuya-night"]');
  await expect(homeCard).toContainText(/跟拍|片長/);
  await expect(homeCard).toContainText(/最多/);
  await expect(homeCard).toContainText(/純照片最多/);
  const cardTextOverflows = await homeCard.getByTestId('template-media-range').evaluate(element => element.scrollWidth > element.clientWidth + 1);
  expect(cardTextOverflows, 'home card range should wrap without truncation').toBe(false);
  const offeredRanges = await page.getByTestId('template-media-range').allTextContents();
  expect(offeredRanges.length).toBeGreaterThan(0);
  expect(offeredRanges.every(range => /固定 \d+ 個素材|至少 \d+ 個素材/.test(range)), 'every offered template has a numeric minimum').toBe(true);
  await homeCard.getByRole('button').first().click();
  const storyRange = page.getByTestId('story-template-range');
  await expect(storyRange).toContainText(/純照片最多/);
  const storyTextOverflows = await storyRange.evaluate(element => element.scrollWidth > element.clientWidth + 1);
  expect(storyTextOverflows, 'story range should wrap without truncation').toBe(false);
  const clip = await colourClip(page);
  const photos = await makeMany(page, 14);
  const items = [...photos, clip];
  if ((page.viewportSize()?.width ?? 0) <= 950) {
    await pickPhotos(page, items, /用澀谷之夜模板選(?:素材|照片)/);
  } else {
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: /選取照片或影片|從相簿選照片/, exact: true }).last().click();
    await (await chooser).setFiles(items);
  }
}

test('mobile shows template range and mixed selected/placed media before export', async ({ page }) => {
  expect((page.viewportSize()?.height ?? 0) > (page.viewportSize()?.width ?? 0), 'mobile viewport is portrait').toBe(true);
  await openMixedClipEditor(page);
  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: '匯出設定', exact: true });
  const summary = sheet.getByTestId('media-range-summary');
  await expect(summary).toBeVisible();
  await summary.locator('summary').click();
  await expect(summary).toContainText(/跟拍|固定|片長/);
  await expect(summary).not.toContainText('純照片');
  await expect(summary).toContainText('影片依格位裁切或定格；只有手動延長才會改變後續拍點。');
  await expect(summary).toContainText(/已選：14 張照片 · 1 支影片 · 共 15 個素材/);
  await expect(summary).toContainText(/實際排入：\d+ 張照片 · \d+ 支影片 · 共 \d+ 個素材/);
  const exportTextOverflows = await summary.locator('p').evaluateAll(elements => elements.some(element => element.scrollWidth > element.clientWidth + 1));
  expect(exportTextOverflows, 'mobile export range should wrap without truncation').toBe(false);
});

test.describe('desktop', () => {
  test.use({ viewport: { width: 1365, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 });

  test('shows the active template range and media counts in the expanded editor details', async ({ page }) => {
    await openMixedClipEditor(page);
    const summary = page.getByTestId('media-range-desktop-summary');
    await expect(summary).toBeVisible();
    await summary.locator('summary').click();
    await expect(summary).toContainText(/跟拍|固定|片長/);
    await expect(summary).not.toContainText('純照片');
    await expect(summary).toContainText('影片依格位裁切或定格；只有手動延長才會改變後續拍點。');
    await expect(summary).toContainText(/已選：14 張照片 · 1 支影片 · 共 15 個素材/);
    await expect(summary).toContainText(/實際排入：\d+ 張照片 · \d+ 支影片 · 共 \d+ 個素材/);
    const exportTextOverflows = await summary.locator('p').evaluateAll(elements => elements.some(element => element.scrollWidth > element.clientWidth + 1));
    expect(exportTextOverflows, 'desktop export range should wrap without truncation').toBe(false);
  });
});

test('updates the range for the selected year-finale version', async ({ page }) => {
  await page.goto('/zh-tw');
  await pickPhotos(page, await makeMany(page, 13), /選取照片或影片|從相簿選照片/);
  await waitForDraft(page, 13);
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open('pw1', 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('projects', 'readwrite');
      const request = tx.objectStore('projects').get('__recap_studio_local_draft__');
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const draft = request.result;
        if (!draft) return reject(new Error('expected local draft to restore'));
        draft.templateId = 'year-finale';
        tx.objectStore('projects').put(draft);
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    };
  }));
  await page.reload();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'year-finale');
  await page.getByRole('button', { name: '模板與配樂' }).click();
  const summary = page.getByTestId('media-range-summary');
  await summary.locator('summary').click();
  await expect(summary).toContainText('固定 13 個素材');
  await page.getByRole('button', { name: '跨年趨勢版本' }).click();
  await expect(summary).toContainText('至少 14 個素材；純照片最多 62 張');
  const exportTextOverflows = await summary.evaluate(element => element.scrollWidth > element.clientWidth + 1);
  expect(exportTextOverflows, 'version-specific range should wrap without truncation').toBe(false);
});
