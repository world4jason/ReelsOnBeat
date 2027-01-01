import { existsSync } from 'node:fs';
import { expect, type Page, test } from '@playwright/test';
import { dictionaries } from '../src/i18n';
import { offered } from '../src/templates/registry';
import { isTemplateReleased } from '../src/templates/release-status';
import { templateName } from '../src/ui/template-names';
import { cutShort } from './fixtures/errors';
import { makeMany, makePhotos, pickPhotos, SMALL } from './fixtures/photos';
import { hold, installHolds } from './helpers/hold';

/** Editing before the video is made: the template, the words, the photos and the preview. */

let pageErrors: Error[];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (error) => {
    if (!cutShort(error)) pageErrors.push(error);
  });
});

test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

/** The editor follows offered order. The home page leads with the featured cards. */
const FEATURED_IDS = ['cinema-memories', 'cinema', 'calling'] as const;
const NAMES = offered.map(({ id }) => templateName('zh-Hant', dictionaries['zh-Hant'], id));
const FEATURED_SET = new Set<string>(FEATURED_IDS);
const HOME_NAMES = [...FEATURED_IDS, ...offered.map(({ id }) => id).filter(id => !FEATURED_SET.has(id))]
  .map(id => templateName('zh-Hant', dictionaries['zh-Hant'], id));

const make = (page: Page) => page.getByRole('button', { name: '製作影片' });
const canvas = (page: Page) => page.getByTestId('preview-canvas');
const drawnFrame = async (page: Page) => Number(await canvas(page).getAttribute('data-frame'));
const pixels = (page: Page) => canvas(page).evaluate((element: HTMLCanvasElement) => element.toDataURL());
const duration = (page: Page) => page.getByTestId('duration');
const choose = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();
const chosen = (page: Page) => page.getByRole('group', { name: '模板' }).locator('[aria-pressed="true"]');
const openPhotos = (page: Page) => page.getByRole('button', { name: /^\d+ 個素材$/ }).click();
const tiles = (page: Page) => page.getByTestId('photo-tile');
const names = (page: Page) => tiles(page).evaluateAll((items) => items.map((item) => item.getAttribute('data-name')));
const handle = (page: Page, number: number) => page.getByRole('button', { name: `第 ${number} 個素材`, exact: true });
const remove = (page: Page, number: number) => page.getByRole('button', { name: `刪除第 ${number} 個素材` }).click();
const bar = (page: Page) => page.getByTestId('undo-bar');
const undo = (page: Page) => bar(page).getByRole('button', { name: '復原' });

async function openEditor(page: Page) {
  await page.goto('/zh-tw');
  await pickPhotos(page, await makePhotos(page, SMALL));
  await expect(make(page)).toBeEnabled();
}

async function leave(page: Page) {
  await page.getByRole('button', { name: '回上一頁' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '捨棄' }).click();
}

test('a template card opens its story and the editor starts with that template', async ({ page }) => {
  await page.goto('/zh-tw');
  const photos = await makePhotos(page, SMALL);
  const cards = page.getByTestId('template-card');
  await expect(cards).toContainText(NAMES.map(() => /[01]:\d\d/));

  for (const [index, name] of HOME_NAMES.entries()) {
    await cards.nth(index).getByRole('button').click();
    await expect(page.getByRole('dialog', { name, exact: true })).toBeVisible();
    await pickPhotos(page, photos, `用${name}模板選素材`);
    await expect(chosen(page)).toHaveText(new RegExp(`${name}$`));
    await leave(page);
  }
  // The main button keeps the default.
  await pickPhotos(page, photos);
  await expect(chosen(page)).toHaveText(/畫中畫$/);
});

test('a card whose photos were cancelled leaves the default for the main button', async ({ page }) => {
  await installHolds(page);
  await page.goto('/zh-tw');
  const photos = await makePhotos(page, SMALL);
  await hold(page, 'reading');
  await page.getByTestId('template-card').getByRole('button', { name: /^愛情底片 0:/ }).click();
  await expect(page.getByRole('dialog', { name: '愛情底片', exact: true })).toBeVisible();
  await pickPhotos(page, photos, '用愛情底片模板選素材');
  await expect(page.getByTestId('prepare-count')).toHaveText('3 / 6');
  await page.getByRole('button', { name: '取消' }).click();
  await hold(page, null);
  await pickPhotos(page, photos);
  await expect(chosen(page)).toHaveText(/畫中畫$/);
});

test('shows all offered templates on the home cards and in the editor', async ({ page }) => {
  await page.goto('/zh-tw');
  const cards = page.getByTestId('template-card');
  await expect(cards).toHaveCount(NAMES.length);
  await expect(cards).toContainText(HOME_NAMES);
  await expect(cards.first()).toContainText(/0:\d\d/);
  await openEditor(page);
  await expect(page.getByRole('group', { name: '模板' }).getByRole('button')).toHaveText(NAMES.map((n) => new RegExp(`${n}$`)));
});

test('a story turns to the next template on a tap and on a swipe, and closes', async ({ page }) => {
  await page.goto('/zh-tw');
  await page.locator('[data-testid="template-card"][data-id="cinema"]').getByRole('button').click();
  const stage = page.getByTestId('story-stage');
  const dialog = (name: string) => page.getByRole('dialog', { name, exact: true });
  await expect(dialog(NAMES[0]!)).toBeVisible();

  const { width, height } = (await stage.boundingBox())!;
  await stage.click({ position: { x: width * 0.75, y: height * 0.5 } });
  await expect(dialog(NAMES[1]!)).toBeVisible();

  const box = (await stage.boundingBox())!;
  const y = box.y + box.height * 0.5;
  await page.mouse.move(box.x + box.width * 0.8, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, y, { steps: 6 });
  await page.mouse.up();
  await expect(dialog(NAMES[2]!)).toBeVisible();

  await stage.click({ position: { x: width * 0.1, y: height * 0.5 } });
  await expect(dialog(NAMES[1]!)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '選取照片或影片' })).toBeVisible();
});

test('a card shows its template drawn from the sample photos', async ({ page }) => {
  await page.goto('/zh-tw');
  const canvas = page.getByTestId('template-card').first().locator('canvas');
  await expect(canvas).toHaveAttribute('data-template', 'cinema');
});

test.describe('with motion enabled', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('the cards in view play by themselves', async ({ page }) => {
    await page.goto('/zh-tw');
    const cards = page.getByTestId('template-card');
    for (const card of [cards.first(), cards.nth(1)]) {
      const canvas = card.locator('canvas[data-frame]');
      const readFrame = async () => Number(await canvas.getAttribute('data-frame'));
      const firstFrame = await readFrame();
      await expect.poll(readFrame).not.toBe(firstFrame);
    }
  });
});

test('changes the duration label with the template', async ({ page }) => {
  test.skip(!isTemplateReleased('pairs'), 'pairs is hidden from new work while its layout is being checked');
  await page.goto('/zh-tw');
  // Picture in picture grows with the photos from the eighth on; Pairs stays at 10 seconds.
  await pickPhotos(page, await makeMany(page, 8));
  await expect(duration(page)).toHaveText('約 11 秒 · 720p');
  await choose(page, '雙月格');
  await expect(duration(page)).toHaveText('約 10 秒 · 720p');
  await expect(page.getByRole('button', { name: '雙月格', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await choose(page, '畫中畫');
  await expect(duration(page)).toHaveText('約 11 秒 · 720p');
});

test('draws the last template picked after rapid switches', async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && !cutShort(message.text())) consoleErrors.push(message.text());
  });
  await openEditor(page);
  await page.getByRole('button', { name: '暫停' }).click();
  const seek = async () => {
    await page.getByRole('slider', { name: '預覽進度' }).fill('100');
    await expect(canvas(page)).toHaveAttribute('data-frame', '100');
  };
  // Every switch in one task, so no draw can finish between them.
  const burst = (names: string[]) =>
    page.getByRole('group', { name: '模板' }).evaluate((group, names) => {
      const buttons = [...group.querySelectorAll('button')];
      for (const name of names) buttons.find((button) => button.textContent!.endsWith(name))!.click();
    }, names);

  await seek();
  await burst([...NAMES, ...NAMES, NAMES.at(-1)!]);
  // And one click at a time, as fast as they go.
  for (const name of [...NAMES, '照片堆']) await choose(page, name);
  await expect(canvas(page)).toHaveAttribute('data-template', 'pile');
  await seek();
  await page.waitForTimeout(500);
  await expect(canvas(page)).toHaveAttribute('data-template', 'pile');
  const afterRush = await pixels(page);

  // The same frame, reached calmly, is the same picture.
  await choose(page, '畫中畫');
  await expect(canvas(page)).toHaveAttribute('data-template', 'nest');
  await expect.poll(() => pixels(page)).not.toBe(afterRush);
  await choose(page, '照片堆');
  await expect(canvas(page)).toHaveAttribute('data-template', 'pile');
  await seek();
  await expect.poll(() => pixels(page)).toBe(afterRush);

  // While playing too.
  await page.getByRole('button', { name: '播放' }).click();
  await burst([...NAMES, ...NAMES, '跨年']);
  await expect(canvas(page)).toHaveAttribute('data-template', 'rollover');
  await page.waitForTimeout(500);
  await expect(canvas(page)).toHaveAttribute('data-template', 'rollover');
  expect(consoleErrors).toEqual([]);
});

test('keeps title and subtitle to one clean line within the limits', async ({ page }) => {
  await openEditor(page);
  await page.getByRole('button', { name: '標題' }).click();
  const title = page.getByRole('textbox', { name: '標題', exact: true });
  const subtitle = page.getByRole('textbox', { name: '副標' });
  await expect(title).toHaveValue('2026');
  await expect(subtitle).toHaveValue('我的這一年');

  await title.fill('我的\n2026\u0007\u200b 🎉👨‍👩‍👧‍👦很長很長很長很長的標題');
  // Newline to space, control and zero-width characters gone, 16 graphemes.
  await expect(title).toHaveValue('我的 2026 🎉👨‍👩‍👧‍👦很長很長很長');
  await expect(page.getByText('16 / 16')).toBeVisible();
  await subtitle.fill('字'.repeat(30));
  await expect(subtitle).toHaveValue('字'.repeat(24));
  await subtitle.fill('  從   1 月到 12 月  ');
  await page.getByRole('button', { name: '完成' }).click();

  await page.getByRole('button', { name: '標題' }).click();
  await expect(title).toHaveValue('我的 2026 🎉👨‍👩‍👧‍👦很長很長很長');
  await expect(subtitle).toHaveValue('從 1 月到 12 月');
});

test('a tap on a photo opens nothing under the templates offered, which draw no caption', async ({ page }) => {
  await openEditor(page);
  const sheet = page.getByRole('dialog', { name: '照片' });
  for (const name of NAMES) {
    await choose(page, name);
    await openPhotos(page);
    await handle(page, 1).click();
    await expect(page.getByRole('textbox')).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: /寫一句話/ })).toHaveCount(0);
    await sheet.getByRole('button', { name: '完成' }).click();
  }
});

test('reorders by dragging', async ({ page }) => {
  await openEditor(page);
  await openPhotos(page);
  const n = (i: number) => `photo-${i}.jpg`;
  const from = (await handle(page, 1).boundingBox())!;
  const to = (await handle(page, 3).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 10 });
  await expect(page.getByTestId('lifted')).toBeVisible();
  await page.mouse.up();
  await expect.poll(() => names(page)).toEqual([2, 3, 1, 4, 5, 6].map(n));
});

test('a deleted photo comes back where it was', async ({ page }) => {
  await openEditor(page);
  await openPhotos(page);
  const before = await names(page);
  await remove(page, 2);
  await expect(tiles(page)).toHaveCount(5);
  await expect(page.getByRole('status').filter({ hasText: '已刪除' })).toHaveCount(1);
  await undo(page).click();
  await expect(bar(page)).toHaveCount(0);
  expect(await names(page)).toEqual(before);
  // And its picture is drawn again.
  await expect
    .poll(() => tiles(page).nth(1).locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
});

test('the offer to undo runs out after about 6 seconds and the photo stays deleted', async ({ page }) => {
  await openEditor(page);
  await openPhotos(page);
  await remove(page, 2);
  const deleted = Date.now();
  await expect(bar(page)).toBeVisible();
  const kept = await names(page);
  await expect(bar(page)).toHaveCount(0, { timeout: 10_000 });
  expect(Date.now() - deleted).toBeGreaterThan(5000);
  expect(await names(page)).toEqual(kept);
});

test('adding photos ends the offer, so that 30 stay the most', async ({ page }) => {
  await installHolds(page);
  await page.goto('/zh-tw');
  const many = await makeMany(page, 30);
  await pickPhotos(page, many);
  await expect(make(page)).toBeEnabled({ timeout: 60_000 });
  await page.getByRole('button', { name: /^\d+ 個素材$/ }).click();
  await hold(page, 'undo');
  await remove(page, 1);
  await expect(bar(page)).toBeVisible();
  await pickPhotos(page, many.slice(0, 1), '加素材');
  await expect(make(page)).toBeEnabled();
  await page.getByRole('button', { name: /^\d+ 個素材$/ }).click();
  await expect(page.getByTestId('photo-tile')).toHaveCount(30);
  await expect(bar(page)).toHaveCount(0);
});

test('plays the preview, pauses, and seeks with the scrubber', async ({ page }) => {
  await openEditor(page);
  await expect(page.getByTestId('segments').locator('> i')).toHaveCount(6);
  await expect.poll(() => drawnFrame(page)).toBeGreaterThan(45);

  await page.getByRole('button', { name: '暫停' }).click();
  await page.waitForTimeout(200);
  const held = await pixels(page);
  await page.waitForTimeout(400);
  expect(await pixels(page)).toBe(held);

  const scrubber = page.getByRole('slider', { name: '預覽進度' });
  await scrubber.fill('150');
  await expect(canvas(page)).toHaveAttribute('data-frame', '150');
  expect(await pixels(page)).not.toBe(held);

  await page.getByRole('button', { name: '播放' }).click();
  await expect.poll(() => drawnFrame(page)).not.toBe(150);
});

async function openExitEditor(page: Page, count = 7) {
  await page.goto('/zh-tw');
  await page.locator('[data-id="vlog-one"]').getByRole('button').first().click();
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /選素材/ }).click();
  await (await picker).setFiles(await makeMany(page, count));
  await expect(canvas(page)).toBeVisible();
}

function previewWave(seconds = 20) {
  const sampleRate = 8000;
  const samples = sampleRate * seconds;
  const wave = Buffer.alloc(44 + samples * 2);
  wave.write('RIFF', 0);
  wave.writeUInt32LE(wave.length - 8, 4);
  wave.write('WAVEfmt ', 8);
  wave.writeUInt32LE(16, 16);
  wave.writeUInt16LE(1, 20);
  wave.writeUInt16LE(1, 22);
  wave.writeUInt32LE(sampleRate, 24);
  wave.writeUInt32LE(sampleRate * 2, 28);
  wave.writeUInt16LE(2, 32);
  wave.writeUInt16LE(16, 34);
  wave.write('data', 36);
  wave.writeUInt32LE(samples * 2, 40);
  for (let index = 0; index < samples; index++) {
    wave.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 440 * index / sampleRate) * 5000), 44 + index * 2);
  }
  return wave;
}

async function usePreviewWave(page: Page) {
  await page.route('**/audio/vlog-one-60.m4a', (route) =>
    route.fulfill({ body: previewWave(), contentType: 'audio/wav' }),
  );
}

test('the editor preview and soundtrack stop together at the end and replay from zero', async ({ page }) => {
  await usePreviewWave(page);
  await openExitEditor(page);
  const progress = page.getByRole('slider', { name: '預覽定位' });
  const last = Number(await progress.getAttribute('max'));
  const audio = page.locator('audio');
  const sound = page.getByRole('button', { name: '播放聲音' });
  test.skip(!existsSync(new URL('../out/audio/vlog-one-60.m4a', import.meta.url)), 'This code-only build does not include the local preview soundtrack.');
  await expect(sound).toBeEnabled({ timeout: 10_000 });
  await page.getByRole('button', { name: '播放/暫停' }).click();
  await progress.fill(String(Math.max(0, last - 24)));
  await sound.click();

  await expect.poll(() => drawnFrame(page), { timeout: 5000 }).toBe(last);
  await expect.poll(() => audio.evaluate((element: HTMLAudioElement) => element.paused)).toBe(true);
  const stoppedAt = await audio.evaluate((element: HTMLAudioElement) => element.currentTime);
  await page.waitForTimeout(300);
  expect(await drawnFrame(page)).toBe(last);
  expect(await audio.evaluate((element: HTMLAudioElement) => element.currentTime)).toBe(stoppedAt);

  await page.getByRole('button', { name: '播放/暫停' }).click();
  await expect.poll(() => drawnFrame(page), { timeout: 1500 }).toBeGreaterThan(0);
  await expect.poll(() => drawnFrame(page)).toBeLessThan(24);
  await expect.poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime)).toBeLessThan(1);
});

test('a silent editor preview stops at the end and replays from zero', async ({ page }) => {
  await openExitEditor(page);
  const progress = page.getByRole('slider', { name: '預覽定位' });
  const last = Number(await progress.getAttribute('max'));
  await page.getByRole('button', { name: '播放/暫停' }).click();
  await progress.fill(String(Math.max(0, last - 12)));
  await page.getByRole('button', { name: '播放/暫停' }).click();
  await expect.poll(() => drawnFrame(page), { timeout: 3000 }).toBe(last);
  await page.waitForTimeout(250);
  expect(await drawnFrame(page)).toBe(last);

  await page.getByRole('button', { name: '播放/暫停' }).click();
  await expect.poll(() => drawnFrame(page), { timeout: 1500 }).toBeGreaterThan(0);
  await expect.poll(() => drawnFrame(page)).toBeLessThan(12);
});

test('the soundtrack still stops if preview animation frames are suspended', async ({ page }) => {
  await usePreviewWave(page);
  await openExitEditor(page);
  const progress = page.getByRole('slider', { name: '預覽定位' });
  const last = Number(await progress.getAttribute('max'));
  const sound = page.getByRole('button', { name: '播放聲音' });
  test.skip(!existsSync(new URL('../out/audio/vlog-one-60.m4a', import.meta.url)), 'This code-only build does not include the local preview soundtrack.');
  await expect(sound).toBeEnabled({ timeout: 10_000 });
  await page.getByRole('button', { name: '播放/暫停' }).click();
  await progress.fill(String(Math.max(0, last - 24)));

  const audio = page.locator('audio');
  await sound.click();
  const start = Math.max(0, last - 24) / 30;
  await expect.poll(() => audio.evaluate((element: HTMLAudioElement) => element.currentTime)).toBeGreaterThan(start + 0.1);
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  await expect.poll(() => audio.evaluate((element: HTMLAudioElement) => element.paused), { timeout: 5000 }).toBe(true);
  await expect.poll(() => drawnFrame(page)).toBe(last);
});

test('asks before going home from the editor in discard, save, continue order', async ({ page }) => {
  await openExitEditor(page);
  const question = page.getByRole('alertdialog', { name: '回首頁？' });
  const close = page.getByRole('button', { name: '回上一頁' });
  await close.click();
  await expect(question.getByRole('button')).toHaveText(['捨棄', '儲存草稿', '繼續編輯']);
  await question.getByRole('button', { name: '繼續編輯' }).click();
  await expect(question).toHaveCount(0);
  await expect(canvas(page)).toBeVisible();
  await close.click();
  await question.getByRole('button', { name: '捨棄' }).click();
  await expect(page.getByRole('button', { name: '選取照片或影片' })).toBeVisible();
  await expect(page.getByRole('button', { name: '繼續編輯', exact: true })).toHaveCount(0);
});

test('discard removes this edit but keeps an earlier saved draft', async ({ page }) => {
  await openExitEditor(page);
  const close = page.getByRole('button', { name: '回上一頁' });
  const question = page.getByRole('alertdialog', { name: '回首頁？' });
  const editTitle = async (value: string) => {
    await page.getByRole('button', { name: '文字', exact: true }).click();
    const field = page.getByRole('textbox', { name: '標題', exact: true });
    await field.fill(value);
    await page.getByRole('button', { name: '完成' }).click();
  };

  await editTitle('SAVED');
  await close.click();
  await question.getByRole('button', { name: '儲存草稿' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '繼續編輯', exact: true })).toBeVisible();

  await page.getByRole('button', { name: '繼續編輯', exact: true }).click();
  await editTitle('UNSAVED');
  await close.click();
  await question.getByRole('button', { name: '捨棄' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '繼續編輯', exact: true })).toBeVisible();

  await page.getByRole('button', { name: '繼續編輯', exact: true }).click();
  await page.getByRole('button', { name: '文字', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue('SAVED');
});

test('browser back opens the same exit choices and continue keeps the editor open', async ({ page }) => {
  await openExitEditor(page);
  await page.goBack();
  const question = page.getByRole('alertdialog', { name: '回首頁？' });
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: '繼續編輯' }).click();
  await expect(question).toHaveCount(0);
  await expect(canvas(page)).toBeVisible();
});

test('saves an edit locally and resumes it after reload', async ({ page }) => {
  await openExitEditor(page, 28);
  await page.getByRole('button', { name: '28 個素材', exact: true }).click();
  const before = await names(page);
  await page.getByRole('button', { name: '完成' }).click();
  await page.getByRole('button', { name: '文字', exact: true }).click();
  await page.getByRole('textbox', { name: '標題', exact: true }).fill('DRAFT99');
  await page.getByRole('button', { name: '完成' }).click();
  await page.getByRole('button', { name: '回上一頁' }).click();
  await page.getByRole('alertdialog', { name: '回首頁？' }).getByRole('button', { name: '儲存草稿' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  const resume = page.getByRole('button', { name: '繼續編輯', exact: true });
  await expect(resume).toBeVisible();
  await page.reload();
  await expect(resume).toBeVisible();
  await resume.click();
  await page.getByRole('button', { name: '28 個素材', exact: true }).click();
  expect(await names(page)).toEqual(before);
  await page.getByRole('button', { name: '完成' }).click();
  await page.getByRole('button', { name: '文字', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue('DRAFT99');
});

test('pairs: starts evenly in photo order for 6, 8 and 30 photos', async ({ page }) => {
  test.skip(!isTemplateReleased('pairs'), 'pairs is hidden from new work while its layout is being checked');
  await page.goto('/zh-tw');
  const files = await makeMany(page, 30);
  for (const sizes of [[1, 1, 1, 1, 1, 1], [1, 1, 2, 1, 1, 2], [5, 5, 5, 5, 5, 5]]) {
    await pickPhotos(page, files.slice(0, sizes.reduce((sum, n) => sum + n)));
    await choose(page, '雙月格');
    await choose(page, '月份分組');
    let number = 0;
    for (const [i, n] of sizes.entries()) {
      const label = `${2 * i + 1}月 – ${2 * i + 2}月`;
      await choose(page, `${label} ${n} 張照片`);
      const order = page.getByRole('list', { name: label }).getByRole('button');
      await expect(order).toHaveCount(n);
      for (let j = 0; j < n; j++) {
        await expect(order.nth(j)).toHaveAccessibleName(`第 ${++number} 張` + (j === n - 1 ? ' · 定格' : ''));
      }
    }
    await choose(page, '取消');
    await leave(page);
  }
});

test('pairs: fill an empty group, reorder, cancel, undo a deletion, add and reset', async ({ page }) => {
  test.skip(!isTemplateReleased('pairs'), 'pairs is hidden from new work while its layout is being checked');
  await page.goto('/zh-tw');
  const files = await makeMany(page, 9);
  await pickPhotos(page, files.slice(0, 8));
  await choose(page, '雙月格');
  await choose(page, '月份分組');
  await choose(page, '移入第 2 張 · 3月 – 4月');
  await expect(page.getByText('每組至少要有一張照片')).toBeVisible();
  await choose(page, '完成');
  await expect(make(page)).toHaveCount(0);
  await choose(page, '3月 – 4月 · 加素材');
  await choose(page, '移入第 3 張 · 5月 – 6月');
  await choose(page, '1月 – 2月 2 張照片');
  const first = page.getByRole('list', { name: '1月 – 2月', exact: true }).getByRole('button');
  await first.first().dragTo(first.last(), { steps: 10 });
  await expect(first.last()).toHaveAccessibleName('第 1 張 · 定格');
  // A drag suppresses the immediately following click. Give the next tap its own press.
  await page.getByRole('button', { name: '完成', exact: true }).click({ delay: 100 });
  await expect(make(page)).toBeEnabled();

  await choose(page, '畫中畫');
  await openPhotos(page);
  await expect.poll(() => names(page)).toEqual(files.slice(0, 8).map(file => file.name));
  await remove(page, 1);
  await undo(page).click();
  await choose(page, '完成');
  await choose(page, '雙月格');
  await pickPhotos(page, files.slice(8), '加素材');
  await choose(page, '月份分組');
  await expect(first.last()).toHaveAccessibleName('第 1 張 · 定格');
  await choose(page, '11月 – 12月 3 張照片');
  await expect(page.getByRole('button', { name: '第 9 張 · 定格' })).toBeVisible();
  await choose(page, '重新平均分配');
  await expect(page.getByRole('button', { name: '1月 – 2月 1 張照片', exact: true })).toBeVisible();
  await choose(page, '取消');
  await choose(page, '月份分組');
  await expect(first.first()).toHaveAccessibleName('第 2 張');
  await choose(page, '完成');
  await choose(page, '9 張照片');
  await remove(page, 3);
  await choose(page, '完成');
  await choose(page, '3月 – 4月 · 加素材');
  await choose(page, '1月 – 2月 2 張照片');
  await choose(page, '重新平均分配');
  await choose(page, '完成');
  await choose(page, '月份分組');
  await expect(first).toHaveCount(1);
  await expect(first.first()).toHaveAccessibleName('第 1 張 · 定格');
});
