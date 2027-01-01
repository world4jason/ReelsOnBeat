// Run with the dev server running. Uses only bundled test pictures, never records music.
import { verificationUrl } from './verification/studio.mjs';
import { runExport } from './verification/export-lease.mjs';
import { discover } from './catalog-data.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { runExport } from './verification/export-lease.mjs';

const base = fileURLToPath(new URL('..', import.meta.url));
const url = await verificationUrl('verify-editor');
const dir = join(base, 'work', 'acceptance', new Date().toISOString().replaceAll(':', '-'));
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const button = name => page.getByRole('button', { name, exact: true });
  const snap = name => page.screenshot({ path: join(dir, name + '.png') });
  await page.goto(url);
  const cards = page.getByTestId('template-card');
  await cards.first().waitFor();
  const { legacy, templates: manifests } = discover(base);
  const expected = ['cinema', 'calling', ...Object.keys(legacy), ...manifests.map(t => t.id),
    'nest', 'pairs', 'pile', 'rollover', 'sticker', 'portal', 'mosaic'];
  const cardIds = () => cards.evaluateAll(nodes => nodes.map(node => node.dataset.id));
  assert.deepEqual(await cardIds(), expected);
  await page.getByLabel('畫面', { exact: true }).selectOption('portrait');
  await page.getByLabel('片長', { exact: true }).selectOption('long');
  await page.getByLabel('風格', { exact: true }).selectOption('cinematic');
  assert.ok(await cards.count() > 0 && await cards.count() < expected.length);
  await button('清除篩選').click();
  assert.deepEqual(await cardIds(), expected);
  await page.locator('[data-testid="template-card"][data-id="travel-2025"]').getByRole('button').first().click();
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /選(?:照片|素材)/ }).click();
  await (await picker).setFiles(Array.from({ length: 8 }, (_, i) => join(base, 'public/samples/0' + (i + 1) + '.webp')));
  const canvas = page.getByTestId('preview-canvas');
  await canvas.waitFor();
  const settings = page.locator('aside').first();
  await settings.getByText(/14\.03/).first().waitFor();
  const track = /Payphone/;
  assert.match(await settings.innerText(), track);
  await button('自動 16 秒').click();
  await settings.getByText(/16\.00/).filter({ visible: true }).first().waitFor();
  assert.match(await settings.innerText(), track);
  await button('配樂：開').click();
  await button('配樂：關').waitFor();
  await settings.getByText('無配樂', { exact: true }).waitFor();
  const ruler = page.getByLabel('時間軸定位', { exact: true });
  const seek = async (frame = 300) => {
    await ruler.evaluate((input, target) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(target));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, frame);
    await page.waitForTimeout(400);
    assert.equal(await ruler.inputValue(), String(frame));
    const active = await page.getByTestId('rendered-timeline').locator('[data-photo-index]').evaluateAll((items, f) =>
      items.filter(el => +el.dataset.startFrame <= f && +el.dataset.endFrame > f)
        .map(el => ({ photo: Number(el.dataset.photoIndex) + 1, end: Number(el.dataset.endFrame) })), frame);
    if (frame === 300) assert.deepEqual(active.map(segment => segment.photo), [5]);
    return active;
  };
  await seek();
  await snap('frame-300');
  const before = join(dir, 'before.png');
  await writeFile(before, Buffer.from(await canvas.evaluate(el => el.toDataURL().split(',')[1]), 'base64'));
  await button('調整第 5 張構圖').click();
  const area = await page.getByRole('dialog').getByRole('img').locator('..').boundingBox();
  assert.ok(area);
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  await page.mouse.down();
  await page.mouse.move(area.x - area.width, area.y + area.height / 2, { steps: 8 });
  await page.mouse.up();
  await snap('drag');
  await button('套用構圖').click();
  await page.waitForTimeout(350);
  await seek();
  await snap('applied');
  const preview = join(dir, 'preview.png');
  await writeFile(preview, Buffer.from(await canvas.evaluate(el => el.toDataURL().split(',')[1]), 'base64'));
  // The two copy fields serve different purposes. Preserve both through a full reload.
  const templates = page.getByRole('group', { name: '模板', exact: true });
  const author = page.getByRole('textbox', { name: '影片署名' });
  await author.fill('TRIP');
  await author.blur();
  await templates.getByRole('button', { name: '來年呼喚' }).click();
  await button('標題').click();
  await page.getByPlaceholder('標題', { exact: true }).fill('TEST99');
  await button('完成').click();
  await button('第 1 張往後移').click();
  const thumbnails = () => page.locator('button[aria-label^=替換第]:visible img').evaluateAll(async nodes =>
    Promise.all(nodes.map(async node => {
      const data = await (await fetch(node.src)).arrayBuffer();
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data))).join('-');
    })));
  const order = await thumbnails();
  assert.equal(order.length, 8);
  await button('照片').click();
  await button('刪除第 3 張').click();
  await button('復原').click();
  await button('完成').click();
  assert.deepEqual(await thumbnails(), order);
  await button('回首頁').click();
  await page.getByRole('alertdialog').getByRole('button', { name: '保存草稿，回首頁', exact: true }).click();
  await button('繼續編輯').waitFor();
  await page.reload();
  await button('繼續編輯').click();
  await button('配樂：關').waitFor();
  assert.deepEqual(await thumbnails(), order);
  await button('標題').click();
  assert.equal(await page.getByPlaceholder('標題', { exact: true }).inputValue(), 'TEST99');
  await button('完成').click();
  await templates.getByRole('button', { name: '旅遊年鑑' }).click();
  assert.equal(await author.inputValue(), 'TRIP');
  assert.equal(await button('自動 16 秒').getAttribute('aria-pressed'), 'true');
  await button('第 2 張往前移').click();
  await page.waitForTimeout(400);
  const [{ end }] = await seek();
  const checks = [end - 1, end, 479];
  for (const f of checks) {
    await seek(f);
    await writeFile(join(dir, f + '.png'), Buffer.from(await canvas.evaluate(el => el.toDataURL().split(',')[1]), 'base64'));
  }
  await button('配樂：關').waitFor();
  await button('製作影片').click();
  await runExport(page, () => button('開始匯出').click());
  const link = page.getByRole('link', { name: '下載影片檔' });
  await link.waitFor({ timeout: 180000 });
  const download = page.waitForEvent('download');
  await link.click();
  const file = join(dir, 'test.mp4');
  await (await download).saveAs(file);
  const { streams } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', file]));
  assert.deepEqual(streams.map(s => s.codec_type), ['video']);
  assert.equal(+streams[0].nb_frames, 480);
  assert.equal(+streams[0].duration, 16);
  const pixels = (source, n) => execFileSync('ffmpeg', ['-v','error','-i',source,'-vf',
    'select=eq(n\\,' + n + '),scale=54:96', '-frames:v','1','-pix_fmt','rgb24','-f','rawvideo','-']);
  const rendered = pixels(file, 300);
  const still = pixels(preview, 0);
  assert.equal(still.length, 54 * 96 * 3);
  assert.equal(rendered.length, still.length);
  const original = pixels(before, 0);
  const change = original.reduce((total, v, i) => total + Math.abs(v - still[i]), 0) / still.length;
  assert.ok(change > 8, 'Crop not applied: ' + change);
  const diff = rendered.reduce((total, v, i) => total + Math.abs(v - still[i]), 0) / still.length;
  assert.ok(diff < 12, 'Preview and export differ at frame 300: ' + diff);
  for (const frame of checks) {
    const a = pixels(join(dir, frame + '.png'), 0);
    const b = pixels(file, frame);
    const delta = a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
    assert.ok(delta < 12, 'Preview and export differ at frame ' + frame + ': ' + delta);
    console.log({ frame, delta });
  }
  assert.deepEqual(errors, []);
  console.log({ file, frames: streams[0].nb_frames, meanChannelDifference: diff, cropChange: change });
} finally {
  await browser.close();
}
