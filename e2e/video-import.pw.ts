import { expect, test } from '@playwright/test';
import { makePhotos, pickPhotos, SMALL } from './fixtures/photos';
import { colourClip } from './helpers/mp4';

async function alternativeClip(page: import('@playwright/test').Page) {
  const bytes = await page.evaluate(async (moduleUrl) => {
    const mb: typeof import('mediabunny') = await import(moduleUrl);
    const canvas = document.createElement('canvas');
    canvas.width = 180;
    canvas.height = 320;
    const context = canvas.getContext('2d')!;
    const output = new mb.Output({ target: new mb.BufferTarget(), format: new mb.Mp4OutputFormat() });
    const source = new mb.CanvasSource(canvas, { codec: 'avc', bitrate: 400_000 });
    output.addVideoTrack(source, { frameRate: 30 });
    await output.start();
    for (let frame = 0; frame < 60; frame++) {
      context.fillStyle = frame < 30 ? '#e74c3c' : '#f1c40f';
      context.fillRect(0, 0, canvas.width, canvas.height);
      await source.add(frame / 30, 1 / 30);
    }
    await output.finalize();
    return [...new Uint8Array(output.target.buffer!)];
  }, '/__test/mediabunny.mjs');
  return { name: 'another-moving.mp4', mimeType: 'video/mp4', buffer: Buffer.from(bytes) };
}

test('replaces only the selected position when a clip is picked', async ({ page }) => {
  await page.goto('/zh-tw');
  const photos = await makePhotos(page, SMALL);
  const clip = await colourClip(page);
  await pickPhotos(page, photos, /選取照片或影片|從相簿選照片/);

  await expect(page.getByRole('button', { name: '6 張照片', exact: true })).toBeVisible();
  await page.locator('main[data-import-state="completed"]').waitFor({ state: 'attached' });
  const selected = await page.getByTestId('preview-canvas').getAttribute('data-template');
  expect(selected).toBeTruthy();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /^替換(?:素材 2|第 2 個素材|第 2 張(?:照片)?)$/ }).click();
  await (await chooser).setFiles([clip]);
  await expect(page.getByRole('button', { name: '6 個項目', exact: true })).toBeVisible();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', selected!);
  await page.getByRole('button', { name: '6 個項目', exact: true }).click();
  await expect(page.getByTestId('photo-tile')).toHaveCount(6);
  await expect(page.getByTestId('photo-tile').evaluateAll((tiles) =>
    tiles.map((tile) => tile.getAttribute('data-name')),
  )).resolves.toEqual([photos[0]!.name, clip.name, ...photos.slice(2).map((file) => file.name)]);
});

test('keeps a video import alive while the page is in the background, then still allows cancellation', async ({ page }) => {
  await page.addInitScript(() => {
    const state = window as Window & {
      __holdPoster?: boolean;
      __heldPosterCallbacks?: Array<() => void>;
      __releasePoster?: () => void;
      __setVisibility?: (value: 'hidden' | 'visible') => void;
    };
    let visibility: 'hidden' | 'visible' = 'visible';
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => visibility === 'hidden' });
    state.__setVisibility = (value) => {
      visibility = value;
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const toBlob = HTMLCanvasElement.prototype.toBlob;
    state.__heldPosterCallbacks = [];
    state.__holdPoster = true;
    state.__releasePoster = () => {
      state.__holdPoster = false;
      for (const encode of state.__heldPosterCallbacks ?? []) encode();
      state.__heldPosterCallbacks = [];
    };
    HTMLCanvasElement.prototype.toBlob = function (callback: BlobCallback, type?: string, quality?: number) {
      if (state.__holdPoster) {
        state.__heldPosterCallbacks!.push(() => toBlob.call(this, callback, type, quality));
      } else {
        toBlob.call(this, callback, type, quality);
      }
    };
  });
  await page.goto('/zh-tw');
  const clip = await colourClip(page);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /選取照片或影片|從相簿選照片/ }).click();
  await (await chooser).setFiles([clip]);
  await expect.poll(() => page.evaluate(() => (window as Window & { __heldPosterCallbacks?: unknown[] }).__heldPosterCallbacks?.length ?? 0)).toBeGreaterThan(0);

  await page.evaluate(() => (window as Window & { __setVisibility?: (value: 'hidden' | 'visible') => void }).__setVisibility?.('hidden'));
  await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe('hidden');
  await page.waitForTimeout(31_000);
  await page.evaluate(() => (window as Window & { __setVisibility?: (value: 'hidden' | 'visible') => void }).__setVisibility?.('visible'));
  await expect.poll(() => page.evaluate(() => document.visibilityState)).toBe('visible');
  await page.evaluate(() => (window as Window & { __releasePoster?: () => void }).__releasePoster?.());
  await expect(page.getByRole('button', { name: '1 個項目', exact: true })).toBeVisible({ timeout: 15_000 });

  await page.getByRole('button', { name: '1 個項目', exact: true }).click();
  await page.evaluate(() => {
    const state = window as Window & { __holdPoster?: boolean; __heldPosterCallbacks?: Array<() => void> };
    state.__holdPoster = true;
    state.__heldPosterCallbacks = [];
  });
  const otherClip = await alternativeClip(page);
  const addChooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog', { name: /素材|照片/ }).getByRole('button', { name: /加素材|加照片/ }).click();
  await (await addChooser).setFiles([otherClip]);
  await expect.poll(() => page.evaluate(() => (window as Window & { __heldPosterCallbacks?: unknown[] }).__heldPosterCallbacks?.length ?? 0)).toBeGreaterThan(0);
  await page.getByRole('button', { name: '取消' }).click();
  await expect(page.getByRole('button', { name: '1 個項目', exact: true })).toBeVisible();
  await page.evaluate(() => (window as Window & { __releasePoster?: () => void }).__releasePoster?.());
  await expect(page.getByRole('button', { name: '1 個項目', exact: true })).toBeVisible();
});
