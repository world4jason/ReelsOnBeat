import { mkdir } from 'node:fs/promises';
import { devices, expect, type Page, test } from '@playwright/test';
import { makePhotos, pickPhotos, SMALL } from '../fixtures/photos';
import { hold, installHolds } from '../helpers/hold';
import { openSavedAs } from '../helpers/stored';
import { startExport } from '../helpers/export';
import { isTemplateReleased } from '../../src/templates/release-status';

/**
 * A picture of every screen, for docs/iphone-test.md. Not a test: `bun run guide` takes them all into `artifacts/`;
 * run with `UPDATE_SCREENS=1` to replace the committed ones, which differ a little from run to run.
 */
const FOLDER = process.env.UPDATE_SCREENS ? 'docs/iphone-test' : 'artifacts/screens';

let pageErrors: Error[];

test.beforeAll(() => mkdir(FOLDER, { recursive: true }));
test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error));
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

/** Every picture the page holds is loaded, the lazy ones too, every font, and nothing is still fading in. */
async function settle(page: Page) {
  await page.evaluate(async () => {
    for (const image of document.images) image.loading = 'eager';
    await document.fonts.ready;
    const ending = document.getAnimations().filter((a) => a.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.all(ending.map((animation) => animation.finished.catch(() => {})));
  });
  await expect
    .poll(() => page.evaluate(() => [...document.images].filter((i) => i.checkVisibility()).every((i) => i.complete)))
    .toBe(true);
}

/** Every picture on the page is loaded, decoded and drawn, so that none of them is blank in the guide. */
async function drawn(page: Page) {
  await settle(page);
  await page.evaluate(async () => {
    const shown = [...document.images].filter((image) => image.checkVisibility());
    await Promise.all(shown.map((image) => image.decode().catch(() => {})));
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

// One picture pixel per CSS pixel, which keeps the files small.
const shoot = async (page: Page, name: string) => {
  await drawn(page);
  await page.screenshot({ path: `${FOLDER}/${name}.png`, scale: 'css', animations: 'disabled' });
};

const make = (page: Page) => page.getByRole('button', { name: '製作影片' });
const done = (page: Page) => page.getByRole('heading', { name: '影片做好了' });
const pickButton = (page: Page) => page.getByRole('button', { name: '選取照片或影片' });
const doneButton = (page: Page) => page.getByRole('button', { name: '完成' }).last();

test('the whole flow, screen by screen', async ({ page }) => {
  await installHolds(page);
  await page.addInitScript(() => {
    // The iPhone's share sheet, so the done screen looks as it does there.
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: async () => {} });
  });

  await page.goto('/zh-tw');
  await expect(pickButton(page)).toBeEnabled();
  await shoot(page, '01-home');

  const photos = await makePhotos(page, SMALL);
  await hold(page, 'reading');
  await pickPhotos(page, photos);
  await expect(page.getByTestId('prepare-count')).toHaveText('3 / 6');
  await shoot(page, '02-preparing');
  await page.getByRole('button', { name: '取消' }).click();
  await hold(page, null);

  await pickPhotos(page, photos.slice(0, 3));
  await expect(page.getByRole('button', { name: '再選素材' })).toBeVisible();
  await shoot(page, '03-too-few');
  await pickPhotos(page, photos.slice(3), '再選素材');
  await expect(make(page)).toBeEnabled();

  const canvas = page.locator('canvas[data-template]');
  for (const [name, id, frame] of [
    ['畫中畫', 'nest', 150],
    ['雙月格', 'pairs', 250],
    ['照片堆', 'pile', 250],
    ['跨年', 'rollover', 100],
    ['貼紙', 'sticker', 100],
    ['時光門', 'portal', 125],
    ['拼格', 'mosaic', 105],
  ] as const) {
    if (!isTemplateReleased(id)) continue;
    await page.getByRole('button', { name, exact: true }).click();
    await expect(canvas).toHaveAttribute('data-template', id);
    await page.getByRole('slider', { name: '預覽進度' }).fill(String(frame));
    await expect(canvas).toHaveAttribute('data-frame', String(frame));
    await shoot(page, `04-editor-${id}`);
  }

  await page.getByRole('button', { name: /^\d+ 個素材$/ }).click();
  await expect(page.getByTestId('photo-tile')).toHaveCount(6);
  await shoot(page, '05-photo-sheet');
  await doneButton(page).click();

  await page.getByRole('button', { name: '標題' }).click();
  await page.getByRole('textbox', { name: '標題', exact: true }).fill('家庭旅行');
  await shoot(page, '07-title');
  await doneButton(page).click();

  await page.getByRole('button', { name: '畫中畫', exact: true }).click();
  await hold(page, 'encoding');
  await startExport(page, 1080);
  // Halfway through the frames, and the bar keeps its last 5% for writing the file.
  await expect(page.getByTestId('percent')).toHaveText(/^4\d%$/);
  await shoot(page, '08-exporting');
  await page.getByRole('button', { name: '取消' }).click();

  await hold(page, 'error');
  await startExport(page, 1080);
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await shoot(page, '10-failed');
  await page.getByRole('button', { name: '關閉' }).click();
  await hold(page, null);

  await startExport(page, 1080);
  await expect(done(page)).toBeVisible({ timeout: 90_000 });
  // Past the opening card, where the picture says something.
  await expect.poll(() => page.locator('video').evaluate((video: HTMLVideoElement) => video.currentTime)).toBeGreaterThan(2);
  await shoot(page, '09-done');

  await page.getByRole('button', { name: '做新的' }).click();
  const sheet = page.getByRole('dialog', { name: '加到主畫面，紀錄不會不見' });
  await expect(sheet).toBeVisible();
  await shoot(page, '11-home-screen-sheet');
  await sheet.getByRole('button', { name: '知道了' }).click();

  // A second video, so the list has more than one row.
  await pickPhotos(page, photos);
  await page.getByRole('button', { name: '愛情底片', exact: true }).click();
  await startExport(page, 1080);
  await expect(done(page)).toBeVisible({ timeout: 90_000 });
  await page.getByRole('button', { name: '做新的' }).click();
  await page.getByRole('tab', { name: /草稿夾/ }).click();
  const rows = page.getByTestId('history-row');
  await expect(rows).toHaveCount(2);
  for (const cover of await rows.locator('img').all()) {
    await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  }
  await shoot(page, '12-home-with-history');
  // The list by itself, with the note on how long it is kept.
  await page
    .getByRole('region', { name: '我做過的影片' })
    .screenshot({ path: `${FOLDER}/13-history-list.png`, scale: 'css', animations: 'disabled' });
  await page.getByRole('button', { name: /^刪除「/ }).first().click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await shoot(page, '21-delete-alert');

  // Only a video saved with Polaroid or Months still has the caption screen.
  await page.getByRole('alertdialog').getByRole('button', { name: '取消' }).click();
  await openSavedAs(page, 'polaroid');
  await page.getByRole('button', { name: /^\d+ 個素材$/ }).click();
  await page.getByRole('button', { name: '第 1 張，寫一句話' }).click();
  await page.getByRole('textbox', { name: '這張照片的一句話' }).fill('第一次去北海道');
  await shoot(page, '06-caption');
});

test('the unsupported screen', async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as { VideoEncoder?: unknown }).VideoEncoder;
  });
  await page.goto('/zh-tw');
  await expect(page.getByRole('heading', { name: '這個瀏覽器無法製作影片' })).toBeVisible();
  await shoot(page, '14-unsupported');
});

test.describe('inside Threads', () => {
  test.use({
    userAgent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Barcelona 390.0.0.28.85',
  });
  test('the banner', async ({ page }) => {
    await page.goto('/zh-tw');
    await expect(page.getByTestId('in-app-banner')).toBeVisible();
    await expect(pickButton(page)).toBeEnabled();
    await shoot(page, '15-threads-banner');

    await page.getByRole('button', { name: '繼續在這裡做' }).click();
    await pickPhotos(page, await makePhotos(page, SMALL));
    await startExport(page, 1080);
    await expect(done(page)).toBeVisible({ timeout: 90_000 });
    await expect
      .poll(() => page.locator('video').evaluate((video: HTMLVideoElement) => video.currentTime))
      .toBeGreaterThan(2);
    await shoot(page, '20-threads-done');
  });
});

test('the other pages', async ({ page }) => {
  await page.goto('/zh-cn');
  await expect(page.getByRole('button', { name: '从相册选照片' })).toBeEnabled();
  await shoot(page, '16-home-zh-cn');
  await page.goto('/nope');
  await expect(page.getByText('找不到這個頁面')).toBeVisible();
  await shoot(page, '17-404');
  await page.goto('/zh-tw/licenses');
  await expect(page.getByRole('heading', { level: 1, name: '授權與隱私' })).toBeVisible();
  await shoot(page, '18-licenses');
});

test.describe('on a computer', () => {
  // Playwright does not let a group change the engine, which is WebKit already.
  const { defaultBrowserType: _, ...desktop } = devices['Desktop Safari'];
  test.use(desktop);
  test('the home page', async ({ page }) => {
    await page.goto('/zh-tw');
    await expect(pickButton(page)).toBeEnabled();
    await shoot(page, '19-desktop-home');
  });
});
