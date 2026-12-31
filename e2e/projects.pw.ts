import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { TextReader, Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';
import { EIGHT, makeMany, makePhotos, type PhotoFile, pickPhotos } from './fixtures/photos';
import { colourClip, probeMp4, sampleFrames } from './helpers/mp4';
import { AGENT_GUIDE_URL } from '../src/config/brand';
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

test('every assistant prompt can be copied by hand when clipboard access is unavailable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await page.goto('/zh-tw');
  await page.getByRole('link', { name: '用 AI 做短片' }).click();
  await expect(page.getByRole('button', { name: /Grok Bot|Muse/ })).toHaveCount(0);
  let sharedPrompt = '';
  for (const bot of ['ChatGPT', 'Claude', 'Gemini', 'Codex', '其他 AI 助理']) {
    await page.getByRole('button', { name: new RegExp(bot) }).click();
    const prompt = page.getByRole('textbox');
    await expect(prompt).toHaveValue(/只用我附上的照片和影片.*等我確認後才製作/);
    sharedPrompt ||= await prompt.inputValue();
    await expect(prompt).toHaveValue(sharedPrompt);
    await expect(prompt).toHaveValue(new RegExp(AGENT_GUIDE_URL));
    await expect(prompt).toHaveAccessibleName(new RegExp(`${bot}.*`));
    const promptLength = await prompt.evaluate((element: HTMLTextAreaElement) => element.value.length);
    await expect.poll(() => prompt.evaluate((element: HTMLTextAreaElement) =>
      [element.selectionStart, element.selectionEnd])).toEqual([0, promptLength]);
  }
  await button(page, '回到 ReelsOnBeat').click();
  await expect(button(page, '選取照片或影片')).toBeVisible();
});

test('only the chosen assistant shows as copied, even when prompts match', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (text: string) => { document.documentElement.dataset.copied = text; } },
  }));
  await page.goto('/zh-tw');
  await page.getByRole('link', { name: '用 AI 做短片' }).click();
  await page.getByRole('button', { name: /^Claude/ }).click();
  await expect(page.getByRole('button', { name: /^Claude/ })).toContainText('已複製');
  await expect(page.getByRole('button', { name: /複製提示詞/ })).toHaveCount(4);
  await expect(page.locator('html')).toHaveAttribute('data-copied', new RegExp(AGENT_GUIDE_URL));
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
  await expect(button(page, '6 個項目')).toBeVisible();
  await expect(button(page, '＋ 補 21 個素材')).toBeVisible();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'portal');
});

test('a revised project keeps the chosen shots, timing and words through export and reopening', async ({ page }, info) => {
  await page.goto('/zh-tw#import');
  await page.evaluate(() => localStorage.setItem('pw1.homeScreenSheetDismissed', '1'));
  const photos = await makePhotos(page, EIGHT.map(p => ({ ...p, width: 360, height: 640 })));
  photos.push(...(await makeMany(page, 17)).map(file => ({ ...file, name: 'added-' + file.name })));
  const order = [7, 0, 1, 3, 4, 5, 6, ...Array.from({ length: 17 }, (_, i) => i + 8)];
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
  expect((await probeMp4(await readFile(path))).frames).toBe(450);

  // The first seven distinct backgrounds, including the newly chosen opening shot.
  const frames = await sampleFrames(page, (await link.getAttribute('href'))!, order.slice(0, 7).map((_, i) => (i + 0.5) * 15 / 24), {
    corner: { x: 12, y: 25, width: 20, height: 20 },
    title: { x: 144, y: 892, width: 220, height: 180 },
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
  const count = button(page, '24 張照片');
  const replace = button(page, '開始新作品');
  await expect(count.or(replace)).toBeVisible();
  if (await replace.isVisible()) await replace.click();
  await expect(count).toBeVisible();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'rollover');
  await expect(page.locator('input[type=range][max="449"]').first()).toBeAttached();
  await button(page, '文字').click();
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
    [await project(files.slice(0, 5)), /6–187/],
    [await project(six, { media: Array.from({ length: 188 }, (_, i) => 'media/' + i + '.jpg') }), /6–187/],
    [await project(files.slice(0, 24), { template: 'pile' }), /剪輯設定/],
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
  await choose(page, await project(files));
  await expect(page.getByText(/31 個回憶/)).toBeVisible({ timeout: 30000 });
});

test('cancelling during photo preparation leaves the next draft usable', async ({ page }) => {
  await page.goto('/zh-tw#import');
  // Use a real batch: modern browsers decode off the main thread.
  const batch = await makeMany(page, 96);
  const files = batch.slice(0, 6);
  await choose(page, await project(batch));
  await expect(page.locator('output')).toContainText(/正在開啟回顧短片.*[1-9]\d* \/ 96/);
  await button(page, '取消').click();
  await choose(page, await project(files, { template: 'mosaic', effects: { sweep: 'mirror' }, shuffle: true }));
  await button(page, '完成').click();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'mosaic');
  await expect(page.getByText('還缺 32 個素材')).toBeVisible();
});

test('same-tab ZIP review and editor agree and export stays downloadable', async ({ page }, info) => {
  await page.goto('/zh-tw');
  await page.locator('a[href="#import"]').click();
  await choose(page, await project(await makeMany(page, 24), { template: 'rollover' }));
  const scrubber = page.locator('input[type=range][max="449"]').first();
  await expect(scrubber).toBeAttached({ timeout: 20000 });
  await button(page, '完成').click();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'rollover');
  await expect(scrubber).toBeAttached();
  await startExport(page, 720);
  const link = page.getByRole('link', { name: '下載影片檔' });
  await expect(link).toBeVisible({ timeout: 90000 });
  const download = page.waitForEvent('download');
  await link.click();
  const path = info.outputPath('rollover.mp4');
  await (await download).saveAs(path);
  expect((await probeMp4(await readFile(path))).frames).toBe(450);
  await expect(link).toBeVisible();
});

test('a gallery template can be opened from a ZIP at its six-item minimum', async ({ page }) => {
  await page.goto('/zh-tw#import');
  await choose(page, await project(await makeMany(page, 6), { template: 'love-film' }));
  await expect(page.getByText(/愛情底片 · 6 個回憶/)).toBeVisible({ timeout: 20000 });
  const end = await page.locator('input[type=range]').first().getAttribute('max');
  await button(page, '完成').click();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'love-film');
  expect(Number(await page.getByTestId('cut-length').getAttribute('data-frames'))).toBeGreaterThan(0);
  await expect(page.locator('input[type=range]').first()).toHaveAttribute('max', end!);
  await expect(button(page, '製作影片')).toBeEnabled();
});
