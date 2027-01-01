import { expect, test, type Page } from '@playwright/test';
import { makePhotos, pickPhotos } from './fixtures/photos';
import { startExport } from './helpers/export';
import { withExport } from './helpers/with-export';

/** Each way an export can fail says what went wrong, what to do next, and a code to report. */

const COUNT = 15;
const alert = (page: Page) => page.getByRole('alertdialog');

async function openEditor(page: Page) {
  await page.goto('/zh-tw');
  await page.locator('[data-testid="template-card"][data-id="shibuya-night"]').getByRole('button').first().click();
  // Each picture has its own width, so that its file can be told from the others.
  const files = await makePhotos(page, Array.from({ length: COUNT }, (_, i) => ({ width: 600 + i * 40, height: 800, color: '#1f618d' })));
  await pickPhotos(page, files, /用澀谷之夜模板選(?:素材|照片)/);
  await expect(page.getByRole('button', { name: '製作影片', exact: true })).toBeEnabled();
  return files;
}

/** The encoder throws on the first frame of a video whose short edge is at least this long. */
const failEncoderFrom = (page: Page, edge: number) => page.addInitScript((edge) => {
  const { encode } = VideoEncoder.prototype;
  VideoEncoder.prototype.encode = function (frame, options) {
    if (Math.min(frame.codedWidth, frame.codedHeight) >= edge) throw new DOMException('https://private.invalid/secret.mov?token=test', 'EncodingError');
    encode.call(this, frame, options);
  };
}, edge);

test('a resolution the browser refuses names it and offers the next one down', async ({ page }) => {
  await page.addInitScript(() => {
    const supported = VideoEncoder.isConfigSupported.bind(VideoEncoder);
    VideoEncoder.isConfigSupported = async (config) =>
      Math.min(config.width, config.height) >= 2160 ? { supported: false, config } : supported(config);
  });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
  });
  await openEditor(page);
  await startExport(page, 2160);
  await expect(alert(page)).toContainText('這個瀏覽器做不了 4K 影片');
  await expect(alert(page).getByTestId('failure-code')).toContainText('4K-CHECK');
  await expect(alert(page).getByRole('button', { name: '改用 1080p', exact: true })).toBeVisible();
  await alert(page).getByRole('button', { name: '回報問題', exact: true }).click();
  await expect(alert(page).locator('a[href="https://ig.me/m/world4jason"]')).toBeInViewport();
  await expect(alert(page)).toContainText('Codec support: unsupported');
  // The same resolution would be refused again.
  await expect(alert(page).getByRole('button', { name: '再試一次' })).toHaveCount(0);
});

test('a browser that refuses even 720p is not told to lower the resolution', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    // The check on load asks about another size, and passes.
    const supported = VideoEncoder.isConfigSupported.bind(VideoEncoder);
    VideoEncoder.isConfigSupported = async (config) =>
      Math.min(config.width, config.height) === 720 ? { supported: false, config } : supported(config);
  });
  await openEditor(page);
  await startExport(page, 720);
  await expect(alert(page).getByTestId('failure-code')).toContainText('720P-CHECK');
  await expect(alert(page)).toContainText('改用 Safari 或 Chrome 可能可以');
  await expect(alert(page)).not.toContainText('較低畫質');
  await expect(alert(page).getByRole('button', { name: /^改用/ })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('refused-720.png') });
});

test('an encoder that breaks says so, and its details can be copied without file names', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => void Object.assign(window, { __copied: text }) },
    });
  });
  await failEncoderFrom(page, 1080);
  const files = await openEditor(page);
  await startExport(page, 1080);
  await expect(alert(page)).toContainText('製作 1080p 時中斷了');
  await expect(alert(page)).toContainText('可能是裝置記憶體不足');
  await expect(alert(page)).not.toContainText('重選素材');
  await expect(alert(page).getByTestId('failure-code')).toContainText('1080P-FRAME-1');
  await expect(alert(page).getByRole('button', { name: '再試一次', exact: true })).toBeVisible();
  await alert(page).getByRole('button', { name: '複製錯誤資訊', exact: true }).click();
  const copied = await page.evaluate(() => (window as unknown as { __copied: string }).__copied);
  expect(copied).toContain('1080P-FRAME-1');
  expect(copied).toContain('EncodingError');
  expect(copied).not.toMatch(/private|secret|token|https?:/);
  expect(copied).toContain('Progress: 0%');
  expect(copied).toContain('Codec support: supported');
  await page.screenshot({ path: testInfo.outputPath('diag-dialog.png') });
  expect(copied).toContain('Quality: 1080p');
  for (const { name } of files) expect(copied).not.toContain(name);

  await withExport(page, () => alert(page).getByRole('button', { name: '改用 720p', exact: true }).click());
  await expect(page.getByRole('link', { name: '下載影片檔' })).toBeVisible({ timeout: 90_000 });
});

test('an item that cannot be read is named, and the button leads to it', async ({ page }, testInfo) => {
  const files = await openEditor(page);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
  });
  const sizes = files.map(({ buffer }) => buffer.length);
  const broken = 2;
  expect(sizes.filter(size => size === sizes[broken])).toHaveLength(1);
  await page.evaluate((size) => {
    const original = window.createImageBitmap.bind(window) as (...args: unknown[]) => Promise<ImageBitmap>;
    window.createImageBitmap = ((source: unknown, ...rest: unknown[]) =>
      source instanceof Blob && source.size === size
        ? Promise.reject(new DOMException('injected', 'InvalidStateError'))
        : original(source, ...rest)) as typeof createImageBitmap;
  }, sizes[broken]!);
  await startExport(page, 720);
  await expect(alert(page)).toContainText(`第 ${broken + 1} 個素材讀不到`, { timeout: 60_000 });
  await expect(alert(page).getByTestId('failure-code')).toContainText('720P-ASSET-');
  await alert(page).getByRole('button', { name: '複製錯誤資訊', exact: true }).click();
  await expect(alert(page)).toContainText('Asset number: 3');
  await expect(alert(page)).toContainText('InvalidStateError');
  await page.screenshot({ path: testInfo.outputPath('diag-manual.png') });
  await alert(page).getByRole('button', { name: '查看這個素材', exact: true }).click();
  await expect(alert(page)).toHaveCount(0);
  const tile = page.locator(`article[data-photo-index="${broken}"]`);
  await expect(tile).toBeInViewport();
  await expect(tile.getByRole('button').first()).toBeFocused();
});

test('music that does not arrive blames the music, not the resolution', async ({ page }) => {
  await page.route('**/audio/**', route => route.abort());
  await openEditor(page);
  await startExport(page, 1080);
  await expect(alert(page)).toContainText('配樂沒有載入');
  await expect(alert(page).getByTestId('failure-code')).toContainText('1080P-MUSIC');
  await expect(alert(page).getByRole('button', { name: /^改用/ })).toHaveCount(0);

  await page.unroute('**/audio/**');
  await withExport(page, () => alert(page).getByRole('button', { name: '再試一次', exact: true }).click());
  await expect(page.getByRole('link', { name: '下載影片檔' })).toBeVisible({ timeout: 90_000 });
});

test.describe('inside another app', () => {
  test.use({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/23B85 Instagram 410.0.0.0',
    viewport: { width: 320, height: 568 },
  });
  test('the alert suggests a real browser and still fits a small phone', async ({ page }, testInfo) => {
    await page.addLocatorHandler(page.getByTestId('in-app-continue'), button => button.click());
    await failEncoderFrom(page, 1080);
    await openEditor(page);
    await startExport(page, 1080);
    await expect(alert(page)).toContainText('改用 Safari 或 Chrome 可能可以');
    await expect(alert(page)).toContainText('重選素材');
    for (const button of await alert(page).getByRole('button').all()) await expect(button).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('failure-small.png') });
  });
});

test('report copies the diagnostic and opens only the Instagram conversation', async ({ page, context }, testInfo) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => void Object.assign(window, { __report: text }) },
    });
  });
  await context.route('https://ig.me/**', route => route.fulfill({ status: 200, body: 'Instagram' }));
  await failEncoderFrom(page, 720);
  await openEditor(page);
  await startExport(page, 720);
  const report = alert(page).getByRole('button', { name: '回報問題', exact: true });
  await expect(report).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('report.png') });
  const opened = context.waitForEvent('page', { timeout: 8000 });
  await report.click();
  const dm = await opened;
  await expect(dm).toHaveURL('https://ig.me/m/world4jason');
  const text = await page.evaluate(() => (window as unknown as { __report: string }).__report);
  expect(text).toContain('720P-FRAME-1');
  expect(text).toContain('EncodingError');
  expect(text).not.toMatch(/private|secret|token|https?:/);
  await dm.close();
  await expect(alert(page)).toBeVisible();
});
