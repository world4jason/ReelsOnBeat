import { verificationUrl } from './verification/studio.mjs';
import { runExport } from './verification/export-lease.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { runExport } from './verification/export-lease.mjs';

const verificationPage = await verificationUrl('verify-mixed-media');
// Run from the project root with a dev server and FFmpeg. No personal media.
const output = 'work/mixed-media';
mkdirSync(output, { recursive: true });
const files = Array.from({ length: 40 }, (_, i) => ({
  buffer: readFileSync('public/samples/' + String(i % 12 + 1).padStart(2, '0') + '.webp'),
  name: 'Trip-' + String(i + 1).padStart(2, '0') + '.webp', mimeType: 'image/webp',
}));
for (let i = 1; i <= 3; i++) {
  const name = 'Trip-video-' + i + '.mp4';
  const file = output + '/' + name;
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i',
    'testsrc2=size=640x360:rate=30:duration=' + (i + 1), '-vf', 'hue=h=' + i * 40,
    '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', file]);
  files.splice(i * 10, 0, { name, buffer: readFileSync(file), mimeType: 'video/mp4' });
}

const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const button = name => page.getByRole('button', { name, exact: true });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(verificationPage);
  await page.locator('[data-testid=template-card][data-id=calling]').getByRole('button').first().click();
  const choice = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /選(?:照片|素材)/ }).click();
  await (await choice).setFiles(files);
  await page.locator('[data-testid=preview-canvas][data-template=calling]').waitFor({ timeout: 60000 });
  await page.getByLabel('時間軸', { exact: true }).getByText('已排入 43／43 個素材', { exact: true }).waitFor();
  const title = page.getByRole('textbox', { name: '標題', exact: true }).first();
  await title.fill('TRIP99');
  await title.press('Tab');
  await button('年度電影').click();
  await page.locator('[data-testid=preview-canvas][data-template=cinema]').waitFor();
  assert.equal(await title.inputValue(), 'TRIP99');
  await title.fill('MOVIE');
  await title.press('Tab');
  await button('來年呼喚').click();
  await page.locator('[data-testid=preview-canvas][data-template=calling]').waitFor();
  assert.equal(await title.inputValue(), 'TRIP99');

  const slider = page.getByLabel('時間軸定位');
  const range = await slider.boundingBox();
  const tip = page.getByRole('tooltip');
  for (const index of [0, 1, 10]) {
    const span = page.getByTestId('rendered-timeline').locator('[data-photo-index="' + index + '"]').first();
    const box = await span.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + 5);
    await tip.getByText(files[index].name, { exact: false }).waitFor();
    await tip.locator('img').evaluate(img => img.decode());
    assert.match(await tip.innerText(), /\d\d:\d\d – \d\d:\d\d/);
  }
  await page.mouse.click(range.x + 75, range.y + 5);
  await tip.waitFor({ state: 'hidden' });
  // The 43-item project fits cinema. Calling now requires its full 61-slot layout.
  await button('年度電影').click();
  await page.locator('[data-testid=preview-canvas][data-template=cinema]').waitFor();
  assert.equal(await title.inputValue(), 'MOVIE');
  await page.getByLabel('時間軸', { exact: true }).getByText('已排入 43／43 個素材', { exact: true }).waitFor();
  if (await button('配樂：開').isVisible()) await button('配樂：開').click();
  const frames = Number(await slider.getAttribute('max')) + 1;
  await button('製作影片').click();
  await runExport(page, () => button('開始匯出').click());
  const link = page.getByRole('link', { name: '下載影片檔' });
  await link.waitFor({ timeout: 120000 });
  const download = page.waitForEvent('download');
  await link.click();
  const file = output + '/mixed.mp4';
  await (await download).saveAs(file);
  const { streams } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,nb_frames', '-of', 'json', file]));
  assert.equal(streams.length, 1);
  assert.equal(streams[0].codec_type, 'video');
  assert.equal(Number(streams[0].nb_frames), frames);
  assert.deepEqual(errors, []);
  console.log('Mixed media passed', { photos: 40, videos: 3, frames });
} finally {
  await browser.close();
}
