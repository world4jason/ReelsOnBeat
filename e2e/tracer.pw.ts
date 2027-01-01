import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { cutShort } from './fixtures/errors';
import { makePhotos, PHOTOS } from './fixtures/photos';
import { probeMp4, sampleFrames, sampleInChromium, test } from './helpers/mp4';
import { startExport } from './helpers/export';

// Picture in picture, which a new video starts with, sits on the 10 second floor with 6 photos.
const DURATION_SEC = 10;
const FRAMES = 300;
/** The first photo, which opens and closes the video, is a neutral dark grey: the plainest sign of a wrong range. */
const FIXTURES = [{ ...PHOTOS[0]!, color: '#111111' }, ...PHOTOS.slice(1), PHOTOS[0]!];

test('seven photos become a 720x1280 silent H.264 MP4 without a watermark', async ({ page, baseURL, player }, testInfo) => {
  const pageErrors: Error[] = [];
  page.on('pageerror', (error) => {
    if (!cutShort(error)) pageErrors.push(error);
  });

  await page.goto('/zh-tw');
  await page.locator('input[type=file]').setInputFiles(await makePhotos(page, FIXTURES));
  await startExport(page, 720);
  const link = page.getByRole('link', { name: '下載影片檔' });
  await expect(link).toBeVisible({ timeout: 90_000 });

  const downloading = page.waitForEvent('download');
  await link.click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('reelsonbeat-2026.mp4');
  const file = testInfo.outputPath('video.mp4');
  await download.saveAs(file);
  const bytes = await readFile(file);

  const { audio, ...video } = await probeMp4(bytes);
  console.log(`${testInfo.project.name} ${JSON.stringify({ ...video, bytes: bytes.length })}`);
  expect(video.codec).toBe('avc');
  expect([video.width, video.height]).toEqual([720, 1280]);
  expect(Math.abs(video.durationSec - DURATION_SEC)).toBeLessThanOrEqual(0.1);
  expect(Math.abs(video.frames - FRAMES)).toBeLessThanOrEqual(1);
  expect(audio).toBeNull();
  // Both engines write limited-range data, so the file must not claim full range.
  expect(video.fullRange).toBe(false);
  expect(bytes.length).toBeLessThan(20 * 1024 * 1024);

  // The first photo alone, one in the middle, and the first again at the end. The two bottom corners have the same
  // background, so both should stay uniform.
  const samples = await sampleFrames(page, (await link.getAttribute('href'))!, [0.1, DURATION_SEC / 2, 9.5], {
    full: { x: 0, y: 0, width: 720, height: 1280 },
    watermark: { x: 460, y: 1238, width: 240, height: 28 },
    opposite: { x: 20, y: 1238, width: 240, height: 28 },
  });
  for (const frame of samples) {
    expect(frame.watermark!.stddev).toBeLessThan(4);
    expect(frame.opposite!.stddev).toBeLessThan(4);
  }
  // The first photo is #111. Read as full-range, limited data shows it near 31.
  const [asPlayed] = await sampleInChromium(player, baseURL!, bytes, [0.1], {
    stage: { x: 20, y: 1238, width: 240, height: 28 },
  });
  console.log(`${testInfo.project.name} grey here ${samples[0]!.opposite!.rgb}, in chromium ${asPlayed!.stage!.rgb}`);
  for (const value of [...samples[0]!.opposite!.rgb, ...asPlayed!.stage!.rgb]) {
    expect(Math.abs(value - 17)).toBeLessThanOrEqual(6);
  }
  const middle = samples[1]!;
  expect(middle.full!.stddev).toBeGreaterThan(10);
  // The middle corner is a photo's own colour.
  const photoColors = FIXTURES.map(({ color }) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)));
  const distance = Math.min(
    ...photoColors.map((rgb) => Math.max(...rgb.map((v, i) => Math.abs(v - middle.opposite!.rgb[i]!)))),
  );
  expect(distance).toBeLessThan(30);

  expect(pageErrors).toEqual([]);
});
