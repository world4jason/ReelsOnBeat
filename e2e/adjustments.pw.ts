import { openSavedAs } from './helpers/stored';
import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { dictionaries } from '../src/i18n';
import { offered } from '../src/templates/registry';
import { makePhotos, pickPhotos, SMALL } from './fixtures/photos';
import { probeMp4, sampleFrames } from './helpers/mp4';
import { startExport } from './helpers/export';
import { templateName } from '../src/ui/template-names';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function openEditor(page: Page) {
  await page.goto('/zh-tw');
  await page.evaluate(() => localStorage.setItem('pw1.homeScreenSheetDismissed', '1'));
  await pickPhotos(page, await makePhotos(page, SMALL));
  await expect(button(page, '調整效果')).toBeEnabled();
}

test('reduced motion starts paused, comparing and cancelling preserve the edit at the current shot', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openEditor(page);
  const canvas = page.getByTestId('preview-canvas');
  await expect(button(page, '播放')).toBeVisible();
  await page.getByRole('slider', { name: '預覽進度' }).fill('35');
  await expect(canvas).toHaveAttribute('data-frame', '35');
  const pixels = () => canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const original = await pixels();
  await button(page, '調整效果').click();
  await button(page, '置中').click();
  await button(page, '完成').click();
  await expect.poll(pixels).not.toBe(original);
  const changed = await pixels();
  await canvas.hover();
  await page.mouse.down();
  await expect.poll(pixels).toBe(original);
  await page.mouse.up();
  await expect.poll(pixels).toBe(changed);
  await button(page, '調整效果').click();
  await button(page, '動感').click();
  await button(page, '取消').click();
  await expect.poll(pixels).toBe(changed);
  await button(page, '調整效果').click();
  await button(page, '還原').click();
  await button(page, '完成').click();
  await expect.poll(pixels).toBe(original);
});

test('speed and layout survive a template switch, MP4 export and reopening a project', async ({ page }, info) => {
  await openEditor(page);
  await button(page, '拼格').click();
  await button(page, '調整效果').click();
  await button(page, '動感').click();
  await page.getByRole('slider', { name: '格線粗細' }).fill('6');
  await button(page, '完成').click();
  await button(page, '畫中畫').click();
  await button(page, '速度 1×').click();
  await button(page, '0.75×').click();
  await button(page, '完成').click();
  await button(page, '拼格').click();
  await expect(button(page, '速度 1.25×')).toBeVisible();
  await startExport(page, 1080);
  const link = page.getByRole('link', { name: '下載影片檔' });
  await expect(link).toBeVisible({ timeout: 60000 });
  const download = page.waitForEvent('download');
  await link.click();
  const path = info.outputPath('adjusted.mp4');
  await (await download).saveAs(path);
  const file = await probeMp4(await readFile(path));
  expect(file.frames).toBe(302);
  expect(await file.audio?.getCodec()).toBe('aac');
  expect(Math.abs((await file.audio!.computeDuration()) - 302 / 30)).toBeLessThan(0.05);
  await button(page, '做新的').click();
  await page.getByRole('tab', { name: /草稿夾/ }).click();
  const row = page.getByTestId('history-row').first();
  await expect(row).toContainText('拼格');
  await page.reload();
  await row.getByRole('button').first().click();
  await button(page, '調整效果').click();
  await expect(page.getByRole('slider', { name: '格線粗細' })).toHaveValue('6');
  await expect(button(page, '左右反轉')).toHaveAttribute('aria-pressed', 'true');
  await button(page, '完成').click();
  await button(page, '畫中畫').click();
  await expect(button(page, '速度 0.75×')).toBeVisible();
});

test('a swipe changes the template and a centred inset reaches the slowed MP4', async ({ page }) => {
  await openEditor(page);
  const canvas = page.getByTestId('preview-canvas');
  const box = (await canvas.boundingBox())!;
  const drag = async (from: number, to: number) => {
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + from * box.width, y);
    await page.mouse.down();
    await page.mouse.move(box.x + to * box.width, y, { steps: 5 });
    await page.mouse.up();
  };
  await drag(0.8, 0.2);
  const nestIndex = offered.findIndex(({ id }) => id === 'nest');
  const nextTemplate = offered[nestIndex + 1]!;
  await expect(button(page, templateName('zh-Hant', dictionaries['zh-Hant'], nextTemplate.id))).toHaveAttribute('aria-pressed', 'true');
  await drag(0.2, 0.8);
  await expect(button(page, '畫中畫')).toHaveAttribute('aria-pressed', 'true');
  await button(page, '調整效果').click();
  await button(page, '柔和').click();
  await button(page, '置中').click();
  await page.getByRole('slider', { name: '小圖大小' }).fill('42');
  await button(page, '完成').click();
  await expect(button(page, '速度 0.8×')).toBeVisible();
  await startExport(page, 1080);
  const link = page.getByRole('link', { name: '下載影片檔' });
  await expect(link).toBeVisible({ timeout: 60000 });
  // The red first photo is now inside the blue second one, clear of both numbers.
  const [shot] = await sampleFrames(page, (await link.getAttribute('href'))!, [1.7], {
    inside: { x: 311, y: 489, width: 15, height: 12 },
    outside: { x: 25, y: 60, width: 15, height: 12 },
  });
  const inset = shot!.inside!.rgb;
  const background = shot!.outside!.rgb;
  expect(inset[0]! - inset[2]!).toBeGreaterThan(80);
  expect(background[2]! - background[0]!).toBeGreaterThan(80);
});

test('timeline: exports a local track and remembers visual settings without saving audio', async ({ page }, info) => {
  await page.goto('/zh-tw');
  await page.evaluate(() => localStorage.setItem('pw1.homeScreenSheetDismissed', '1'));
  // This legacy template can now be opened only through project history.
  await pickPhotos(page, await makePhotos(page, SMALL));
  await startExport(page, 1080);
  await expect(page.getByRole('link', { name: '下載影片檔' })).toBeVisible({ timeout: 60000 });
  await button(page, '做新的').click();
  await openSavedAs(page, 'timeline');
  await expect(button(page, '6 個素材')).toBeVisible();
  // One second of PCM with a short click. A local track shorter than the
  // sequence should end in silence and leave the video length untouched.
  const wav = Buffer.alloc(44 + 16000);
  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(16000, 40);
  wav.writeInt16LE(24000, 8044);
  await pickPhotos(page, [{ name: 'click.wav', mimeType: 'audio/wav', buffer: wav }], '音訊');
  await expect(button(page, '播放聲音')).toBeEnabled();
  await button(page, '調整效果').click();
  for (const name of ['開場倒數', '結尾彩紙']) {
    const toggle = page.getByRole('checkbox', { name });
    await expect(toggle).toBeChecked();
    await toggle.uncheck();
  }
  await page.getByRole('textbox', { name: '結尾年份' }).fill('2030');
  await button(page, '動感').click();
  await button(page, '完成').click();
  await startExport(page, 1080);
  const link = page.getByRole('link', { name: '下載影片檔' });
  await expect(link).toBeVisible({ timeout: 60000 });
  const download = page.waitForEvent('download');
  await link.click();
  const path = info.outputPath('timeline-adjusted.mp4');
  await (await download).saveAs(path);
  const video = await probeMp4(await readFile(path));
  expect(video.frames).toBe(859);
  expect(Math.abs(await video.audio!.computeDuration() - 859 / 30)).toBeLessThan(0.05);
  await button(page, '做新的').click();
  await page.getByRole('tab', { name: /草稿夾/ }).click();
  const row = page.getByTestId('history-row').first();
  await expect(row).toContainText('時間軸');
  await page.reload();
  await row.getByRole('button').first().click();
  await expect(button(page, '速度 1.25×')).toBeVisible();
  await expect(button(page, '播放聲音')).toHaveCount(0);
  await button(page, '調整效果').click();
  await expect(page.getByRole('checkbox', { name: '開場倒數' })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: '結尾彩紙' })).not.toBeChecked();
  await expect(page.getByRole('textbox', { name: '結尾年份' })).toHaveValue('2030');
});
