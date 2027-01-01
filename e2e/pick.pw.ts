import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { cutShort } from './fixtures/errors';
import { makeMany, makePhotos, type PhotoFile, PHOTOS, pickPhotos } from './fixtures/photos';
import { probeMp4 } from './helpers/mp4';
import { startExport } from './helpers/export';

/** Choosing photos. Nothing is uploaded: they are read in the browser. */

let pageErrors: Error[];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (error) => {
    if (!cutShort(error)) pageErrors.push(error);
  });
});

test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const tiles = (page: Page) => page.getByTestId('photo-tile');
const names = (page: Page) => tiles(page).evaluateAll((items) => items.map((item) => item.getAttribute('data-name')));
const openPhotos = (page: Page) => page.getByRole('button', { name: /^\d+ 個素材$/ }).click();
const namesOf = (files: PhotoFile[]) => files.map((file) => file.name);
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const close = (a: number[], b: number[]) => a.every((value, i) => Math.abs(value - b[i]!) < 12);

/** The corner pixel of every thumbnail in the sheet. */
async function thumbnails(page: Page) {
  return tiles(page).evaluateAll((items) =>
    Promise.all(
      items.map(async (item) => {
        const image = item.querySelector('img')!;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(image, 2, 2, 1, 1, 0, 0, 1, 1);
        return { corner: Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)) };
      }),
    ),
  );
}

test('keeps the picked order, skips a corrupt file, and fills transparency with white', async ({ page }) => {
  await page.goto('/zh-tw');
  const jpegs = await makePhotos(page);
  const [png] = await makePhotos(page, [{ width: 900, height: 900, color: '#1f618d', png: true }]);
  const corrupt = { name: 'bad.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nope') };
  const reversed = [...jpegs].reverse();
  const [big] = await makePhotos(page, [{ width: 6000, height: 4000, color: '#1e8449' }]);
  const picked = [...reversed.slice(0, 3), corrupt, ...reversed.slice(3), { ...png!, name: 'clear.png' }];
  picked.push({ ...big!, name: 'big.jpg' });

  await pickPhotos(page, picked);
  await expect(page.getByText('有 1 個素材無法讀取，已略過')).toBeVisible();
  await openPhotos(page);

  const kept = picked.filter((file) => file !== corrupt);
  expect(await names(page)).toEqual(namesOf(kept));
  const thumbs = await thumbnails(page);
  for (const [i, file] of kept.entries()) {
    const source = jpegs.findIndex((jpeg) => jpeg.name === file.name);
    const flat = file.name === 'big.jpg' ? rgb('#1e8449') : [255, 255, 255];
    const expected = source < 0 ? flat : rgb(PHOTOS[source]!.color);
    expect(close(thumbs[i]!.corner, expected), `${file.name} ${thumbs[i]!.corner}`).toBe(true);
  }
});

test('keeps 40 photos when changing from four beats to two', async ({ page }) => {
  await page.goto('/zh-tw');
  const files = await makeMany(page, 40);
  await page.locator('[data-testid="template-card"][data-id="camera-roll"]').getByRole('button').first().click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /選素材/ }).click();
  await (await chooser).setFiles(files);
  await expect(page.getByTestId('preview-canvas')).toBeVisible({ timeout: 60_000 });
  await page.getByRole('button', { name: '模板與配樂', exact: true }).click();
  const length = page.getByTestId('cut-length');
  await expect(length).toContainText('片長 01:00');
  await expect(length).toHaveAttribute('data-frames', '1800');
  await expect(length).toContainText('28／40');
  await page.getByRole('button', { name: /2 拍 ·/ }).click();
  await expect(length).toContainText('片長 00:44');
  await expect(length).toHaveAttribute('data-frames', '1322');
  await expect(page.getByText(/28／40/)).toHaveCount(0);
  await page.getByRole('button', { name: '素材網格', exact: true }).click();
  await expect(page.getByRole('button', { name: '替換第 40 張照片', exact: true }).first()).toBeVisible();
});

test('needs 6 photos, adds after the existing ones, and deletes', async ({ page }) => {
  await page.goto('/zh-tw');
  const files = await makeMany(page, 34);
  await pickPhotos(page, files.slice(0, 4));

  await expect(page.getByText('再選 2 個素材就能預覽')).toBeVisible();
  await expect(page.getByRole('button', { name: '還差 2 張' })).toBeDisabled();
  await expect(page.getByText('至少要 6 張')).toBeVisible();

  await pickPhotos(page, files.slice(4, 6), '再選素材');
  await expect(page.getByRole('button', { name: '製作影片' })).toBeEnabled();

  await openPhotos(page);
  await page.getByRole('button', { name: '刪除第 2 個素材' }).click();
  expect(await names(page)).toEqual(namesOf([files[0]!, ...files.slice(2, 6)]));
  await page.getByRole('button', { name: '完成' }).click();
  await expect(page.getByRole('button', { name: '還差 1 張' })).toBeDisabled();

  // Adding 28 more to the five retained photos must not trim the list at 30.
  await openPhotos(page);
  await pickPhotos(page, files.slice(6, 34), '加素材');
  await expect(page.getByText('33 張照片', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  await openPhotos(page);
  expect(await names(page)).toEqual(namesOf([files[0]!, ...files.slice(2, 6), ...files.slice(6, 34)]));
});

test('shows numbered tiles while preparing, and cancel drops the batch', async ({ page }) => {
  // Holds the real decode after `__allow` picked files, so the preparing screen stands still.
  await page.addInitScript(() => {
    const gate = { __allow: 3, __started: 0 };
    Object.assign(window, gate);
    const state = window as unknown as typeof gate;
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = (async (...args: Parameters<typeof createImageBitmap>) => {
      if (args[0] instanceof File) {
        const turn = ++state.__started;
        while (turn > state.__allow) await new Promise((resolve) => setTimeout(resolve, 20));
      }
      return decode(...args);
    }) as typeof createImageBitmap;
  });
  const allow = (more: number) =>
    page.evaluate((more) => {
      const state = window as unknown as { __allow: number; __started: number };
      state.__allow = state.__started + more;
    }, more);
  await page.goto('/zh-tw');
  const files = await makeMany(page, 14);
  const badges = page.getByRole('main').getByRole('listitem');

  await pickPhotos(page, files.slice(0, 8));
  await expect(page.getByRole('heading', { name: '正在準備素材' })).toBeVisible();
  await expect(page.getByTestId('prepare-count')).toHaveText('3 / 8');
  // Three numbered tiles, then five grey ones of the same size.
  await expect(badges).toHaveText(['1', '2', '3', '', '', '', '', '']);
  await page.getByRole('button', { name: '取消' }).click();
  await expect(page.getByRole('button', { name: '選取照片或影片' })).toBeVisible();

  await allow(100);
  await pickPhotos(page, files.slice(0, 6));
  await expect(page.getByRole('button', { name: '製作影片' })).toBeVisible();
  // Cancelling an addition keeps what was there.
  await openPhotos(page);
  await allow(1);
  await pickPhotos(page, files.slice(8, 14), '加素材');
  await expect(page.getByTestId('prepare-count')).toHaveText('7 / 12');
  await page.getByRole('button', { name: '取消' }).click();
  await openPhotos(page);
  expect(await names(page)).toEqual(namesOf(files.slice(0, 6)));
});

test('shows a photo the fast decoder refuses', async ({ page }) => {
  await page.addInitScript(() => {
    const decode = window.createImageBitmap.bind(window);
    window.createImageBitmap = ((...args: Parameters<typeof createImageBitmap>) =>
      args[0] instanceof File
        ? Promise.reject(new DOMException('refused', 'InvalidStateError'))
        : decode(...args)) as typeof createImageBitmap;
  });
  await page.goto('/zh-tw');
  await pickPhotos(page, await makePhotos(page));
  await expect(page.getByRole('button', { name: '製作影片' })).toBeEnabled();
  await openPhotos(page);
  await expect(tiles(page)).toHaveCount(6);
  await expect(page.getByText(/無法讀取/)).toHaveCount(0);
});

test('30 large photos make a video', async ({ page }, testInfo) => {
  await page.goto('/zh-tw');
  await pickPhotos(page, await makeMany(page, 30, PHOTOS));
  await startExport(page, 720);
  const link = page.getByRole('link', { name: '下載影片檔' });
  await expect(link).toBeVisible({ timeout: 90_000 });
  const downloading = page.waitForEvent('download');
  await link.click();
  const file = testInfo.outputPath('video.mp4');
  await (await downloading).saveAs(file);
  const video = await probeMp4(await readFile(file));
  expect([video.codec, video.width, video.height, video.audio]).toEqual(['avc', 720, 1280, null]);
  // Picture in picture at its longest, 20 seconds.
  expect(Math.abs(video.frames - 600)).toBeLessThanOrEqual(1);
});

test.describe('inside Threads', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Barcelona 390.0.0.28.85',
  });

  test('on a short phone, scrolling shows both footer links below the first template', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto('/zh-tw');
    const prompt = page.getByTestId('in-app-browser-dialog');
    await expect(prompt).toBeVisible();
    await expect(prompt).toContainText('Safari');
    await expect(page.getByTestId('onboarding-tip')).toBeHidden();
    await page.getByTestId('in-app-continue').click();
    await expect(prompt).toBeHidden();
    await expect(page.getByTestId('onboarding-tip')).toBeVisible();
    await page.reload();
    await expect(page.getByTestId('header-guide-btn')).toBeEnabled();
    await expect(prompt).toBeHidden();
    const button = page.getByTestId('template-card').first().getByRole('button').first();
    await expect(button).toBeEnabled();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    const links = [
      page.getByRole('link', { name: '授權與隱私' }),
      page.getByRole('link', { name: '查看 GitHub 公開原始碼' }),
    ];
    for (const link of links) {
      await expect(link).toBeInViewport({ ratio: 1 });
      await expect.poll(async () => {
        const pick = (await button.boundingBox())!;
        return (await link.boundingBox())!.y >= pick.y + pick.height;
      }).toBe(true);
    }
  });
});

test('the row of templates always ends on a cut-off card', async ({ page }) => {
  for (const [width, height] of [[360, 568], [375, 553], [390, 600], [412, 600], [390, 844]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/zh-tw');

    await expect(async () => {
      const cutOff = await page.getByTestId('template-card').evaluateAll((cards) => {
        const edge = document.documentElement.clientWidth;
        return cards.map((card) => card.getBoundingClientRect())
          .filter(({ left, right }) => left < edge && right > edge)
          .map(({ left, right }) => ({ showing: edge - left, past: right - edge }));
      });
      const viewport = `${width}×${height}`;
      expect(cutOff, viewport).toHaveLength(1);
      expect(cutOff[0]!.showing, viewport).toBeGreaterThanOrEqual(40);
      expect(cutOff[0]!.past, viewport).toBeGreaterThanOrEqual(30);
    }).toPass();
  }
});
