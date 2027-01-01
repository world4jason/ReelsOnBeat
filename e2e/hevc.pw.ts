import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { probeMp4 } from './helpers/mp4';
import { startExport } from './helpers/export';

// Use an explicit local HEVC fixture so a codec test never uploads or commits personal video.
// HEVC_FIXTURE=/path/to/test40.mp4 npm run e2e -- hevc --project=webkit
// For --project=chromium set HEVC_CHROME=1 for installed Chrome or HEVC_EXPECT=unsupported for a build without HEVC.
// Generate with ffmpeg: -f lavfi -i 'testsrc2=s=1920x1080:r=30:d=40'
// -vf "drawbox=x=500:y=250:w=920:h=580:color=red:t=fill:enable='lt(mod(t,1),0.5)',drawbox=x=500:y=250:w=920:h=580:color=blue:t=fill:enable='gte(mod(t,1),0.5)'"
// -c:v libx265 -tag:v hvc1 test40.mp4
if (process.env.HEVC_CHROME) test.use({ channel: 'chrome' });
const source = process.env.HEVC_FIXTURE;
const stills = Array.from({ length: 7 }, (_, i) => path.resolve('public/samples/0' + (i + 1) + '.webp'));
test.skip(!source, 'Set HEVC_FIXTURE to the generated test40.mp4');

async function home(page: Page) {
  await page.goto('/zh-tw');
  await page.getByTestId('onboarding-tip').getByRole('button', { name: '略過教學' }).click();
}
async function openProject(page: Page, files: string[]) {
  await page.locator('[data-testid="template-card"][data-id="vlog-one"]').first().getByRole('button').first().click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('story-pick-btn').click();
  await (await chooser).setFiles(files);
}
async function checkNotice(page: Page) {
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('HEVC', { timeout: 10000 });
  await expect(dialog).toContainText(path.basename(source!));
  await expect(dialog).toContainText('H.264');
  await dialog.getByRole('button', { name: '關閉' }).click({ trial: true });
  await page.screenshot({ path: test.info().outputPath('skipped.png'), scale: 'css', animations: 'disabled' });
  await dialog.getByRole('button', { name: '關閉' }).click();
}
test('HEVC mixed import, motion in preview and H.264 download', async ({ page }, info) => {
  test.setTimeout(120000);
  await home(page);
  const start = Date.now();
  await openProject(page, [source!, ...stills.slice(0, 6)]);
  const canvas = page.getByTestId('preview-canvas');
  const tiles = page.getByTestId('editor-media-dock').locator('article[data-photo-index]');
  if (process.env.HEVC_EXPECT === 'unsupported') {
    await checkNotice(page);
    await expect(tiles).toHaveCount(6);
    await expect(canvas).toHaveAttribute('data-template', 'vlog-one');
    const pick = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: '加素材', exact: true }).first().click({ timeout: 4000 });
    await (await pick).setFiles(stills[6]!);
    await expect(tiles).toHaveCount(7);
    return;
  }
  await expect(tiles).toHaveCount(7, { timeout: 15000 });
  await expect(canvas).toHaveAttribute('data-template', 'vlog-one');
  console.log('import ms', Date.now() - start);
  const seek = page.getByTestId('editor-media-dock').getByRole('slider');
  for (const [frame, sign] of [[6, 1], [21, -1], [36, 1]] as const) {
    await seek.evaluate((el, n) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, String(n));
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, frame);
    await expect.poll(() => canvas.evaluate((el, direction) => {
      const c = el as HTMLCanvasElement;
      const rgb = c.getContext('2d')!.getImageData(c.width / 2, c.height * 0.4, 1, 1).data;
      return direction * (rgb[0]! - rgb[2]!);
    }, sign)).toBeGreaterThan(70);
    await canvas.screenshot({ path: info.outputPath('preview-' + frame + '.png') });
  }
  const began = Date.now();
  await startExport(page, 1080);
  const download = page.getByRole('link', { name: '下載影片檔' });
  await expect(download).toBeVisible({ timeout: 80000 });
  const pending = page.waitForEvent('download');
  await download.click();
  const file = info.outputPath('hevc-output.mp4');
  await (await pending).saveAs(file);
  console.log('export ms', Date.now() - began);
  const mp4 = await probeMp4(await readFile(file));
  expect(mp4.codec).toBe('avc');
  expect(mp4.audio).toBeTruthy();
  expect([mp4.width, mp4.height, mp4.frames]).toEqual([1080, 1920, 453]);
});

test('unsupported HEVC alone and in the library does not block other media', async ({ page }) => {
  test.skip(process.env.HEVC_EXPECT !== 'unsupported');
  await home(page);
  await openProject(page, [source!]);
  await checkNotice(page);
  await page.getByRole('tab', { name: '素材', exact: true }).click();
  const picker = page.waitForEvent('filechooser');
  await page.getByTestId('library-add-empty').click();
  await (await picker).setFiles([stills[0]!, source!, stills[1]!]);
  await checkNotice(page);
  await expect(page.getByTestId('library-tile')).toHaveCount(2);
  await expect(page.getByTestId('library-import-progress')).toBeHidden();
});

test('a stalled HEVC decoder times out without losing the next photo', async ({ page }) => {
  test.skip(process.env.HEVC_EXPECT !== 'unsupported');
  test.setTimeout(50000);
  await page.addInitScript(() => {
    const check = VideoDecoder.isConfigSupported.bind(VideoDecoder);
    VideoDecoder.isConfigSupported = config => /^(hvc1|hev1)/i.test(config.codec)
      ? new Promise<VideoDecoderSupport>(() => {}) : check(config);
  });
  await home(page);
  await openProject(page, [source!, stills[0]!]);
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('HEVC', { timeout: 38000 });
  await checkNotice(page);
  await expect(page.getByTestId('editor-media-dock').locator('article[data-photo-index]')).toHaveCount(1);
});
