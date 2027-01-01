import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { makeMany, pickPhotos } from './fixtures/photos';
import { colourClip, probeMp4, sampleFrames } from './helpers/mp4';
import { startExport } from './helpers/export';

test('video: imports without making frame JPEGs, survives a draft reload, and exports', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    const tracked = window as Window & { __canvasBlobCount?: number };
    tracked.__canvasBlobCount = 0;
    const toBlob = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback, type, quality) {
      tracked.__canvasBlobCount = (tracked.__canvasBlobCount ?? 0) + 1;
      return toBlob.call(this, callback, type, quality);
    };
  });

  await page.goto('/zh-tw');
  const card = page.locator('[data-testid="template-card"][data-id="shibuya-night"]');
  await card.getByRole('button').click();
  await expect(page.getByRole('dialog', { name: '澀谷之夜', exact: true })).toBeVisible();
  const clip = await colourClip(page);
  await page.unrouteAll({ behavior: 'wait' });
  const photos = await makeMany(page, 14);
  const items = [...photos.slice(0, 3), clip, ...photos.slice(3)];
  await pickPhotos(page, items, /用澀谷之夜模板選(?:素材|照片)/);
  await expect(page.getByRole('button', { name: '15 個素材', exact: true })).toBeVisible();

  // Fourteen still photos need a few size variants. A two-second clip should add only its poster,
  // not dozens of JPEGs made by encoding every decoded video frame.
  const importEncodes = await page.evaluate(() => (window as Window & { __canvasBlobCount?: number }).__canvasBlobCount ?? 0);
  expect(importEncodes, 'canvas JPEG encodes during photo and clip import').toBeLessThanOrEqual(30);

  await page.getByRole('button', { name: '回上一頁' }).click();
  const exit = page.getByRole('alertdialog', { name: '回首頁？' });
  await exit.getByRole('button', { name: '儲存草稿' }).click();
  await expect(exit).toHaveCount(0, { timeout: 90_000 });
  const resume = page.getByRole('button', { name: '繼續編輯', exact: true });
  await expect(resume).toBeVisible();
  await page.reload();
  await expect(resume).toBeVisible({ timeout: 20_000 });
  await resume.click();

  await page.getByRole('button', { name: '15 個素材', exact: true }).click();
  const tile = page.getByTestId('photo-tile').nth(3);
  await expect(tile).toHaveAttribute('data-name', 'moving.mp4');
  await expect(tile.locator('svg[data-icon="play"]')).toBeVisible();
  await page.getByRole('dialog', { name: /素材|照片/ }).getByRole('button', { name: '完成' }).click();

  await startExport(page, 1080);
  const link = page.getByRole('link', { name: '下載影片檔' });
  await expect(link).toBeVisible({ timeout: 90_000 });
  const downloading = page.waitForEvent('download');
  await link.click();
  const file = testInfo.outputPath('video-draft.mp4');
  await (await downloading).saveAs(file);
  const video = await probeMp4(await readFile(file));
  expect(video.codec).toBe('avc');
  expect(video.durationSec).toBeGreaterThan(0);

  const samples = await sampleFrames(page, (await link.getAttribute('href'))!, [5, 6.3], {
    corner: { x: 20, y: 20, width: 20, height: 20 },
  });
  for (const [i, sample] of samples.entries()) {
    const [, green, blue] = sample.corner!.rgb;
    expect(i === 0 ? blue! - green! : green! - blue!).toBeGreaterThan(90);
  }
});
