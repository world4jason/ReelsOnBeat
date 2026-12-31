import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { TextReader, Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';
import { EIGHT, makeMany, makePhotos, type PhotoFile, pickPhotos } from './fixtures/photos';
import { colourClip, probeMp4, sampleFrames } from './helpers/mp4';
import { startExport } from './helpers/export';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const choose = (page: Page, file: PhotoFile) => pickPhotos(page, [file], '選擇 ZIP 檔');

async function project(files: PhotoFile[], overrides: Record<string, unknown> = {}) {
  const zip = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
  const paths = files.map(file => 'media/' + file.name);
  const script = { version: 1, template: 'nest', media: paths, ...overrides };
  await zip.add('project.json', new TextReader(JSON.stringify(script)));
  for (const [index, file] of files.entries()) {
    await zip.add(paths[index]!, new Uint8ArrayReader(file.buffer), { level: 0 });
  }
  return { name: 'my-wrapped.zip', mimeType: 'application/zip', buffer: Buffer.from(await zip.close()) };
}

test('both bot prompts can be copied by hand when clipboard access is unavailable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await page.goto('/zh-tw');
  await page.getByRole('link', { name: '用 AI 做短片' }).click();
  for (const [bot, source] of [['Grok Bot', '在 X 的貼文'], ['Muse', '在 Instagram 和 Threads 的貼文']] as const) {
    await page.getByRole('button', { name: new RegExp(bot) }).click();
    const prompt = page.getByRole('textbox');
    await expect(prompt).toHaveValue(new RegExp(source));
    await expect(prompt).toHaveValue(/\/agent\.md/);
  }
  await button(page, '回到 ReelsOnBeat').click();
  await expect(button(page, '選取照片或影片')).toBeVisible();
});

test('a ZIP opened from the preview link plays a clip, cancels, and can be opened again', async ({ page }) => {
  await page.goto('/zh-tw#import');
  const file = await project([await colourClip(page), ...await makeMany(page, 5)], {
    template: 'portal', style: 'Cinematic', preset: 'soft', effects: { drift: 'still', photoSize: 90 },
  });
  await choose(page, file);
  await expect(page.getByText(/Cinematic · 6 個回憶/)).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole('img', { name: '影片預覽' })).toBeVisible();
  await button(page, '取消').click();
  await choose(page, file);
  await button(page, '完成').click({ timeout: 20000 });
  await expect(button(page, '速度 0.8×')).toBeVisible();
  await expect(button(page, '6 個項目')).toBeVisible();
  await button(page, '調整效果').click();
  await expect(button(page, '靜止')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('slider', { name: '照片大小' })).toHaveValue('90');
});

test('a revised project keeps the chosen shots, timing and words through export and reopening', async ({ page }, info) => {
  await page.goto('/zh-tw#import');
  await page.evaluate(() => localStorage.setItem('pw1.homeScreenSheetDismissed', '1'));
  const photos = await makePhotos(page, EIGHT.map(p => ({ ...p, width: 360, height: 640 })));
  const order = [7, 0, 1, 3, 4, 5, 6];
  const file = await project(photos.filter((_, i) => i !== 2), {
    template: 'rollover', title: 'WEEKEND', subtitle: 'Road trip', speed: 125, effects: { shade: 'off', yearSize: 130 },
    media: order.map(i => 'media/' + photos[i]!.name),
  });
  await choose(page, file);
  await button(page, '完成').click();
  await startExport(page, 1080);
  const link = page.getByRole('link', { name: '下載影片檔' });
  await expect(link).toBeVisible({ timeout: 90000 });
  const download = page.waitForEvent('download');
  await link.click();
  const path = info.outputPath('project.mp4');
  await (await download).saveAs(path);
  expect((await probeMp4(await readFile(path))).frames).toBe(240);

  // One complete run of seven distinct backgrounds, including the newly chosen opening shot.
  const frames = await sampleFrames(page, (await link.getAttribute('href'))!, order.map((_, i) => 0.1 + i * 0.2), {
    corner: { x: 12, y: 25, width: 20, height: 20 },
    title: { x: 95, y: 605, width: 530, height: 95 },
  });
  for (const [i, frame] of frames.entries()) {
    const colour = EIGHT[order[i]!]!.color;
    const expected = [1, 3, 5].map(start => parseInt(colour.slice(start, start + 2), 16));
    frame.corner!.rgb.forEach((v, c) => expect(Math.abs(v - expected[c]!)).toBeLessThan(20));
    expect(frame.title!.stddev).toBeGreaterThan(8);
  }

  await button(page, '做新的').click();
  const row = page.getByTestId('history-row').first();
  await expect(row).toContainText('跨年');
  await page.reload();
  await row.getByRole('button').first().click();
  await expect(button(page, '7 張照片')).toBeVisible();
  await expect(button(page, '速度 1.25×')).toBeVisible();
  await button(page, '調整效果').click();
  await expect(button(page, '關閉')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('slider', { name: '年份大小' })).toHaveValue('130');
  await button(page, '完成').click();
  await button(page, '標題').click();
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue('WEEKEND');
  await expect(page.getByRole('textbox', { name: '副標' })).toHaveValue('Road trip');
});

test('bad archives, missing or unreadable media, unsupported effects and counts allow another try', async ({ page }) => {
  await page.goto('/zh-tw#import');
  const files = await makeMany(page, 31);
  const six = files.slice(0, 6);
  const paths = six.map(file => 'media/' + file.name);
  const invalid = [
    [{ name: 'oops.zip', mimeType: 'application/zip', buffer: Buffer.from('oops') }, /原始 ZIP 檔/],
    [await project(files.slice(0, 5)), /6–30 張/],
    [await project(files), /6–30 張/],
    [await project(six, { version: 2 }), /剪輯設定/],
    [await project(six, { speed: 101 }), /剪輯設定/],
    [await project(six, { effects: { drift: 'wide' } }), /剪輯設定/],
    [await project(six, { media: [...paths.slice(1), paths[1]] }), /剪輯設定/],
    [await project(six, { media: [...paths.slice(1), 'media/missing.jpg'] }), /遺失或無法讀取/],
    [await project([{ ...files[0]!, buffer: Buffer.from('oops') }, ...six.slice(1)]), /遺失或無法讀取/],
    [await project([...six, { ...files[0]!, name: 'extra.txt' }]), /原始 ZIP 檔/],
  ] as const;
  for (const [zip, reason] of invalid) {
    await choose(page, zip);
    await expect(page.getByRole('main').getByRole('alert')).toContainText(reason);
  }
  await choose(page, await project(files.slice(0, 30)));
  await expect(page.getByText(/30 個回憶/)).toBeVisible({ timeout: 30000 });
});

test('cancelling during photo preparation leaves the next draft usable', async ({ page }) => {
  await page.addInitScript(() => {
    const decode = window.createImageBitmap.bind(window);
    let reads = 0;
    window.createImageBitmap = ((...args: Parameters<typeof createImageBitmap>) =>
      args[0] instanceof File && ++reads === 2 ? new Promise(() => {}) : decode(...args)) as typeof createImageBitmap;
  });
  await page.goto('/zh-tw#import');
  const files = await makeMany(page, 6);
  await choose(page, await project(files));
  await expect(page.getByText(/正在開啟回顧短片.*1 \/ 6/)).toBeVisible();
  await button(page, '取消').click();
  await choose(page, await project(files, { template: 'mosaic', effects: { sweep: 'mirror' }, shuffle: true }));
  await button(page, '完成').click();
  await button(page, '調整效果').click();
  await expect(button(page, '上下反轉')).toHaveAttribute('aria-pressed', 'true');
});
