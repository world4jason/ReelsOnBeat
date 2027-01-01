import { verificationUrl } from './verification/studio.mjs';
import { runExport } from './verification/export-lease.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { runExport } from './verification/export-lease.mjs';

const baseURL = await verificationUrl('verify-quality-roundtrip');
const output = 'work/quality-roundtrip';
await mkdir(output, { recursive: true });
const browser = await chromium.launch(process.env.BROWSER_PATH ? { executablePath: process.env.BROWSER_PATH } : { channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 430, height: 880 }, acceptDownloads: true });
  page.setDefaultTimeout(20_000);
  page.on('pageerror', error => console.error('pageerror:', error.message));
  const button = name => page.getByRole('button', { name, exact: true });
  async function confirmMobileExport() {
    await button('製作影片').click();
    const sheet = page.getByRole('dialog', { name: '匯出設定' });
    assert.equal(await sheet.getByRole('combobox').inputValue(), '2160');
    await runExport(page, () => sheet.getByRole('button', { name: '開始匯出' }).click());
  }
  await page.goto(baseURL);
  console.log('home ready');
  await page.locator('[data-testid="template-card"][data-id="sticker"]').getByRole('button').first().click();
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /選(?:照片|素材)/ }).click();
  const photos = Array.from({ length: 24 }, (_, i) => 'public/samples/' + String(i % 12 + 1).padStart(2, '0') + '.webp');
  await (await picker).setFiles(photos);
  try {
    await page.locator('[data-testid="preview-canvas"][data-template="sticker"]').waitFor({ timeout: 30_000 });
  } catch (error) {
    console.error('upload editor did not load:', (await page.locator('body').innerText()).slice(-1400));
    throw error;
  }
  console.log('upload editor ready');
  const qualitySelect = page.locator('select[aria-label="匯出畫質"]:visible').first();
  assert.equal(await qualitySelect.inputValue(), '2160', 'Mobile projects must default to 4K');
  const musicToggle = button('配樂：開');
  if (await musicToggle.isVisible()) await musicToggle.click();
  await confirmMobileExport();
  console.log('first 4K export started');
  const saveFirst = page.waitForEvent('download', { timeout: 300_000 });
  await page.getByRole('link', { name: '下載影片檔', exact: true }).click({ timeout: 300_000 });
  await (await saveFirst).saveAs(output + '/first-4k.mp4');
  console.log('first 4K export complete');
  assert.match(await page.locator('body').innerText(), /4K/);

  await button('回去修改').click();
  await page.locator('[data-testid="preview-canvas"][data-template="sticker"]').waitFor();
  assert.equal(await page.locator('select[aria-label="匯出畫質"]:visible').first().inputValue(), '2160', '4K must remain selected after returning to edit');
  console.log('4K selection persisted after return');
  await confirmMobileExport();
  const saveSecond = page.waitForEvent('download', { timeout: 300_000 });
  await page.getByRole('link', { name: '下載影片檔', exact: true }).click({ timeout: 300_000 });
  await (await saveSecond).saveAs(output + '/second-4k.mp4');
  assert.match(await page.locator('body').innerText(), /4K/);

  for (const file of ['first-4k.mp4', 'second-4k.mp4']) {
    const metadata = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', output + '/' + file], { encoding: 'utf8' }));
    assert.equal(metadata.streams[0]?.width, 2160, file + ' width');
    assert.equal(metadata.streams[0]?.height, 3840, file + ' height');
    console.log(file, metadata.streams[0].width + 'x' + metadata.streams[0].height);
  }
} finally {
  await browser.close();
}
