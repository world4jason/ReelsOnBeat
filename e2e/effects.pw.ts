import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { isTemplateReleased } from '../src/templates/release-status';
import { cutShort } from './fixtures/errors';
import { EIGHT, makeMany, makePhotos, pickPhotos, SMALL } from './fixtures/photos';
import { colourClip, probeMp4, sampleFrames, scanVideo } from './helpers/mp4';
import { startExport } from './helpers/export';

/**
 * What each offered template does, read from the file a person downloads. The limits were measured on 8 photos.
 * - `frames`: the length, at 30 frames a second.
 * - `golden`: the frames compared with the committed reference pictures.
 * - `plain`: frames with the same plain background in both bottom corners that should stay uniform.
 * - `blank`: the frames that are empty, by design. One frame either side is allowed, since a
 *   fade can end a frame apart on another machine.
 * - `still`: the most frames the picture may stand unchanged: `end` for the hold that ends the video, `rest` for
 *   any time before it.
 * - `words`: a title and a subtitle typed before the video is made, so that the pictures show them.
 */
const TEMPLATES = ([
  // Measured: 25 at the end, 19 before it.
  { id: 'nest', name: '畫中畫', frames: 333, golden: [40, 151, 200, 325], plain: [40, 200], blank: [], still: { end: 30, rest: 23 } },
  // The finished page is held for the last 53 frames. The final ease into each cell reads as up to 7 still frames at 90×160.
  { id: 'pairs', name: '雙月格', frames: 300, golden: [10, 150, 290], plain: [10, 150, 290], blank: [], still: { end: 60, rest: 8 } },
  // Starts on a white page, goes white once between the spiral and the pile, and holds the full pile for 35 frames.
  { id: 'pile', name: '照片堆', frames: 300, golden: [30, 150, 295], plain: [8], blank: [0, 1, 2, 3, 4, 54], still: { end: 40, rest: 34 } },
  // Measured: 21 at the end, 14 before it. The title is a year, so that its digits still roll over.
  {
    id: 'rollover',
    name: '跨年',
    frames: 300,
    golden: [10, 75, 290],
    plain: [10, 150, 290],
    blank: [],
    still: { end: 25, rest: 17 },
    words: { title: '1999', subtitle: '從一月走到十二月的每一天' },
  },
  // A sticker a beat: measured 9 frames at most, and 8 at the end.
  {
    id: 'sticker',
    name: '貼紙',
    frames: 300,
    golden: [10, 150, 290],
    plain: [10, 150, 290],
    blank: [],
    still: { end: 11, rest: 12 },
    words: { title: '我們的第一趟長途家庭旅行回憶', subtitle: '從一月走到十二月的每一天' },
  },
  // The last three windows disappear together on the final frame.
  { id: 'portal', name: '時光門', frames: 400, golden: [4, 100, 225, 398, 399], plain: [4, 399], blank: [], still: { end: 12, rest: 12 } },
  // The last sweep completes on frame 346. Only the grid fades over the last photo.
  { id: 'mosaic', name: '拼格', frames: 377, golden: [45, 105, 169, 277, 376], plain: [0, 376], blank: [], still: { end: 34, rest: 20 } },
] as const).filter(({ id }) => isTemplateReleased(id));

/** The colour of each photo of `EIGHT`, as red, green and blue. */
const COLOURS = EIGHT.map(({ color }) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)));

const NAMES = TEMPLATES.map(({ name }) => name);
const choose = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

/**
 * A new video takes a random seed, which moves the insets of 畫中畫 and sizes the stickers of 貼紙. The reference
 * pictures need the same one every time.
 */
const fixSeed = (page: Page) =>
  page.addInitScript(() => {
    const random = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = (<T extends ArrayBufferView<ArrayBuffer>>(array: T) => {
      if (!(array instanceof Uint32Array) || array.length !== 1) return random(array);
      array[0] = 2026;
      return array;
    }) as typeof crypto.getRandomValues;
  });

/** Types the title and the subtitle on the Aa screen. */
async function typeWords(page: Page, { title, subtitle }: { title: string; subtitle: string }) {
  await page.getByRole('button', { name: '標題' }).click();
  await page.getByRole('textbox', { name: '標題', exact: true }).fill(title);
  await page.getByRole('textbox', { name: '副標' }).fill(subtitle);
  await page.getByRole('button', { name: '完成' }).click();
}

/** Makes the video, and gives the link that downloads it. */
async function make(page: Page) {
  await startExport(page, 720);
  const link = page.getByRole('link', { name: '下載影片檔' });
  await expect(link).toBeVisible({ timeout: 90_000 });
  return link;
}

for (const template of TEMPLATES) {
  const { id, name, frames, golden, plain, blank, still } = template;
  test(`${id}: the downloaded video is complete, moves, shows every photo and looks as before`, async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => {
      if (!cutShort(error)) errors.push(error.message);
    });
    page.on('console', (message) => {
      if (message.type() === 'error' && !cutShort(message.text())) errors.push(message.text());
    });
    await fixSeed(page);

    await page.goto('/zh-tw');
    await pickPhotos(page, await makePhotos(page, EIGHT));
    await choose(page, name);
    await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', id);
    // Golden frames are indexed against the original template cut and score.
    await page.getByRole('group', { name: '影片長度' }).getByRole('button', { name: '原版' }).click();
    await page.getByRole('combobox', { name: '配樂' }).selectOption('original');
    if ('words' in template) await typeWords(page, template.words);
    const link = await make(page);
    const downloading = page.waitForEvent('download');
    await link.click();
    const file = testInfo.outputPath(`${id}.mp4`);
    await (await downloading).saveAs(file);
    const bytes = await readFile(file);

    const video = await probeMp4(bytes);
    expect(video.codec).toBe('avc');
    expect([video.width, video.height]).toEqual([720, 1280]);
    expect(Math.abs(video.durationSec - frames / 30)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(video.frames - frames)).toBeLessThanOrEqual(1);
    if (id === 'portal' || id === 'mosaic') {
      expect(await video.audio?.getCodec()).toBe('aac');
      expect(Math.abs((await video.audio!.computeDuration()) - frames / 30)).toBeLessThan(0.05);
    } else expect(video.audio).toBeNull();
    expect(bytes.length).toBeLessThan(20 * 1024 * 1024);
    // Checked here: decoding below loads a second Mediabunny into the page, which says so loudly.
    expect(errors).toEqual([]);

    const url = (await link.getAttribute('href'))!;
    const samples = await sampleFrames(
      page,
      url,
      plain.map((frame) => (frame + 0.5) / 30),
      {
        watermark: { x: 460, y: 1238, width: 240, height: 28 },
        opposite: { x: 20, y: 1238, width: 240, height: 28 },
      },
    );
    for (const [i, sample] of samples.entries()) {
      expect(sample.opposite!.stddev, `frame ${plain[i]}`).toBeLessThan(4);
      expect(sample.watermark!.stddev, `frame ${plain[i]}`).toBeLessThan(4);
    }

    // 跨年 lays a 28% shade over its photos.
    const shade = id === 'rollover' ? 0.72 : 1;
    const colours = COLOURS.map((colour) => colour.map((value) => Math.round(value * shade)));
    const scan = await scanVideo(page, url, { colours, keep: golden, still: 1 });

    const empty = scan.frames.flatMap(({ spread }, frame) => (spread < 10 ? [frame] : []));
    const allowed: number[] = blank.flatMap((frame) => [frame - 1, frame, frame + 1]);
    expect(empty.filter((frame) => !allowed.includes(frame)), 'frames with nothing on them').toEqual([]);

    // Every frame is looked at: some photos are on screen for only two or three.
    const unseen = colours.flatMap((_, i) => (scan.frames.some(({ shares }) => shares[i]! > 0.01) ? [] : [i + 1]));
    expect(unseen, 'photos never on screen').toEqual([]);

    // The stretches of unchanged picture, each as the frame it starts on.
    const starts = scan.frames.flatMap(({ change }, frame) => (change > 1 ? [frame] : []));
    const lengths = starts.map((start, i) => (starts[i + 1] ?? scan.frames.length) - start);
    const end = lengths.pop()!;
    const rest = Math.max(...lengths);
    console.log(`${testInfo.project.name} ${id} ${bytes.length} bytes, still ${rest} frames at most, ${end} at the end`);
    expect(rest, 'frames the picture stood unchanged before the end').toBeLessThanOrEqual(still.rest);
    expect(end, 'frames of the hold at the end').toBeLessThanOrEqual(still.end);

    // Two exports of the same photos differ in under 0.01% of the pixels.
    for (const frame of golden) {
      expect
        .soft(scan.pictures[frame]!)
        .toMatchSnapshot(`${id}-f${frame}.png`, { threshold: 0.1, maxDiffPixelRatio: 0.002 });
    }
  });
}

test('a photo deleted in the editor is nowhere in the video', async ({ page }) => {
  await page.goto('/zh-tw');
  await pickPhotos(page, await makePhotos(page, EIGHT));
  await page.getByRole('button', { name: /^\d+ 個素材$/ }).click();
  await page.getByRole('button', { name: '刪除第 3 個素材' }).click();
  await page.getByRole('dialog', { name: '照片' }).getByRole('button', { name: '完成' }).click();
  await expect(page.getByText('7 張照片')).toBeVisible();

  const link = await make(page);
  const scan = await scanVideo(page, (await link.getAttribute('href'))!, { colours: COLOURS, keep: [], still: 1 });
  const seen = COLOURS.map((_, i) => scan.frames.some(({ shares }) => shares[i]! > 0.01));
  expect(seen).toEqual(EIGHT.map((_, i) => i !== 2));
});

test('sticker: a photo with transparent parts is a sticker as it is, in the video too', async ({ page }) => {
  await page.goto('/zh-tw');
  // Six plain photos, which all go behind, and six cut-outs, which are then the stickers.
  const jpegs = await makeMany(page, 6);
  const cutouts = await makePhotos(
    page,
    ['#1e8449', '#b9770e', '#1f618d', '#7d3c98', '#117a65', '#b03a2e'].map((color) => ({ width: 900, height: 900, color, png: true })),
  );
  await pickPhotos(page, [...jpegs, ...cutouts.map((file, i) => ({ ...file, name: `cutout-${i + 1}.png` }))]);
  await choose(page, '貼紙');
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'sticker');

  const link = await make(page);
  // The first sticker is the first cut-out, a green disc in the exact middle, over the first photo. Its square is
  // 30% to 40% of the width, so 216 to 288 in the 720 video, and the disc two thirds of that.
  const [first] = await sampleFrames(page, (await link.getAttribute('href'))!, [8.5 / 30], {
    disc: { x: 350, y: 630, width: 20, height: 20 },
    // Inside the smallest square and outside the largest disc, clear of the number on the photo behind.
    beside: { x: 448, y: 538, width: 14, height: 14 },
  });
  const near = (rgb: number[], to: number[]) => rgb.every((value, c) => Math.abs(value - to[c]!) < 30);
  expect(near(first!.disc!.rgb, [30, 132, 73]), `disc ${first!.disc!.rgb}`).toBe(true);
  // The photo behind, #b03a2e, and not the white a flattened PNG would bring.
  expect(near(first!.beside!.rgb, [176, 58, 46]), `beside ${first!.beside!.rgb}`).toBe(true);
});

test('lasts 10 to 20 seconds in the short templates at 6 and at 30 photos', async ({ page }) => {
  await page.goto('/zh-tw');
  const files = await makeMany(page, 30);
  await pickPhotos(page, files.slice(0, 6));
  const seconds = async () => {
    const all: number[] = [];
    for (const name of NAMES) {
      await choose(page, name);
      await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
      all.push(Number((await page.getByTestId('duration').textContent())!.match(/約 (\d+) 秒/)![1]));
    }
    return all;
  };
  const six = await seconds();
  await pickPhotos(page, files.slice(6), '加素材');
  await expect(page.getByText('30 張照片')).toBeVisible({ timeout: 60_000 });
  const thirty = await seconds();
  expect(six).toEqual([10, 10, 10, 10, 10, 13, 13]);
  expect(thirty).toEqual([20, 10, 12, 10, 10, 13, 13]);
});

test('portal: with six items a photo leaves before returning and the cutout stays in front', async ({ page }) => {
  await page.goto('/zh-tw');
  const photos = SMALL.map((photo, i) => i === 2 ? { ...photo, png: true } : photo);
  await pickPhotos(page, await makePhotos(page, photos));
  await choose(page, '時光門');
  const link = await make(page);
  // The blue photo moves from the upper right to below the title. The red
  // background must be visible at its old position when it reappears.
  const [first, next, last] = await sampleFrames(page, (await link.getAttribute('href'))!, [25.5, 48.5, 399.5].map(f => f / 30), {
    upper: { x: 442, y: 274, width: 16, height: 16 },
    lower: { x: 400, y: 828, width: 16, height: 16 },
    subject: { x: 325, y: 1152, width: 20, height: 20 },
  });
  const strongest = (rgb: number[]) => rgb.indexOf(Math.max(...rgb));
  expect(strongest(first!.upper!.rgb)).toBe(2);
  expect(strongest(next!.upper!.rgb)).toBe(0);
  expect(strongest(next!.lower!.rgb)).toBe(2);
  expect(strongest(last!.subject!.rgb)).toBe(1);
});

test('portal: all 27 photos keep their identity as the windows expand', async ({ page }) => {
  await page.goto('/zh-tw');
  // Give every photo a distinct colour, including the ones that enter mid-flight.
  const colours = Array.from({ length: 27 }, (_, i) => [
    40 + (i % 4) * 64, 40 + (Math.floor(i / 4) % 4) * 64, i < 16 ? 64 : 192,
  ]);
  const photos = colours.map(rgb => ({ width: 360, height: 480, color: `rgb(${rgb.join(',')})` }));
  await page.locator('[data-testid="template-card"][data-id="portal"]').getByRole('button').first().click();
  await pickPhotos(page, await makePhotos(page, photos), '用時光門模板選素材');
  const link = await make(page);
  const scan = await scanVideo(page, (await link.getAttribute('href'))!, { colours, keep: [], still: 1 });
  const unseen = colours.flatMap((_, i) => scan.frames.some(({ shares }) => shares[i]! > 0.01) ? [] : [i + 1]);
  expect(unseen, 'photos never on screen').toEqual([]);
  expect(scan.frames).toHaveLength(400);
  // A moving window used to exchange one fully visible photo for another in a
  // single frame. Ignore small edge fragments and the persistent background.
  const swaps: number[] = [];
  for (let frame = 1; frame < scan.frames.length; frame++) {
    const before = scan.frames[frame - 1]!.shares;
    const after = scan.frames[frame]!.shares;
    const gone = before.some((share, i) => i > 0 && share > 0.01 && after[i]! < 0.002);
    const arrived = after.some((share, i) => i > 0 && share > 0.01 && before[i]! < 0.002);
    if (gone && arrived) swaps.push(frame);
  }
  expect(swaps, 'abrupt window replacements').toEqual([]);
  // In the old cut frame 341 replaced 23 with 27 on the same path.
  expect(scan.frames.some(({ shares }) => shares[22]! > 0.01 && shares[26]! > 0.01)).toBe(true);
});

test('portal: a short video moves in the export, loops and plays with the score', async ({ page }) => {
  await page.goto('/zh-tw');
  await page.evaluate(() => localStorage.setItem('pw1.homeScreenSheetDismissed', '1'));
  const clip = await colourClip(page);
  const pictures = await makeMany(page, 5);
  await pickPhotos(page, [clip, ...pictures]);
  await expect(page.getByRole('button', { name: '時光門', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '播放聲音' }).click();
  await expect.poll(() => page.locator('audio').evaluate((el: HTMLAudioElement) => el.currentTime)).toBeGreaterThan(0.1);
  const link = await make(page);
  await page.getByRole('button', { name: '播放聲音' }).click();
  await expect(page.locator('video')).toHaveJSProperty('muted', false);
  await expect(link).toBeVisible();
  await page.getByRole('button', { name: '做新的' }).click();
  await page.getByRole('tab', { name: /草稿夾/ }).click();
  const row = page.getByTestId('history-row').first();
  await expect(row).toContainText('時光門');
  await page.reload();
  await row.getByRole('button').first().click();
  const saved = await make(page);
  const samples = await sampleFrames(page, (await saved.getAttribute('href'))!, [0.8, 1.3, 2.2], {
    centre: { x: 340, y: 493, width: 35, height: 18 },
  });
  for (const [i, sample] of samples.entries()) {
    const [, green, blue] = sample.centre!.rgb;
    expect(i === 1 ? green! - blue! : blue! - green!).toBeGreaterThan(90);
  }
});

test('mosaic: a clip in the second slot moves inside the tiles and the first photo returns', async ({ page }) => {
  await page.goto('/zh-tw');
  await page.evaluate(() => localStorage.setItem('pw1.homeScreenSheetDismissed', '1'));
  const pictures = await makeMany(page, 7);
  pictures.splice(1, 0, await colourClip(page));
  await page.getByTestId('template-card').getByRole('button', { name: /^拼格 0:/ }).click();
  await pickPhotos(page, pictures, '用拼格模板選素材');
  await expect(page.getByRole('button', { name: '拼格', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '播放聲音' }).click();
  const listen = () => expect.poll(() => page.locator('audio').evaluate((el: HTMLAudioElement) => el.currentTime)).toBeGreaterThan(0.1);
  await listen();
  await choose(page, '時光門');
  await listen();
  await choose(page, '拼格');
  await listen();
  const link = await make(page);
  const shots = await sampleFrames(page, (await link.getAttribute('href'))!, [0, 32, 59, 375].map(f => (f + 0.5) / 30), {
    centre: { x: 350, y: 630, width: 20, height: 20 },
    corner: { x: 20, y: 20, width: 20, height: 20 },
  });
  for (const i of [0, 3]) {
    const [red, green, blue] = shots[i]!.corner!.rgb;
    expect(red! - Math.max(green!, blue!)).toBeGreaterThan(90);
  }
  expect(shots[1]!.centre!.rgb[2]).toBeGreaterThan(220);
  expect(shots[2]!.centre!.rgb[1]).toBeGreaterThan(220);
});

test('cinema: pick any year and keep the selection after duration changes without offering timeline', async ({ page }) => {
  await page.goto('/zh-tw');
  await expect(page.locator('[data-testid="template-card"][data-id="timeline"]')).toHaveCount(0);
  await page.locator('[data-testid="template-card"][data-id="cinema"]').getByRole('button').first().click();
  await pickPhotos(page, await makePhotos(page, SMALL), '用年度電影模板選素材');
  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toBeVisible();
  await expect(page.getByRole('button', { name: '時間軸' })).toHaveCount(0);
  const year = (n: number) => page.locator('fieldset button').filter({ hasText: String(n) });
  await expect(year(2026)).toHaveAttribute('aria-pressed', 'true');
  for (const n of [2023, 2024, 2025, 2026]) {
    await year(n).click();
    await expect(year(n)).toHaveAttribute('aria-pressed', 'true');
  }
  await expect.poll(async () => {
    const frame = Number(await canvas.getAttribute('data-frame'));
    return frame >= 138 && frame < 217;
  }).toBe(true);
  const box = (await canvas.boundingBox())!;
  await page.mouse.click(box.x + box.width * 1111 / 1280, box.y + box.height / 2);
  await expect(year(2024)).toHaveAttribute('aria-pressed', 'true');
  await choose(page, '60 秒');
  await expect(year(2024)).toHaveAttribute('aria-pressed', 'true');
  await choose(page, '標題');
  await expect(page.getByRole('textbox', { name: '標題', exact: true })).toHaveValue('2024');
});

test('pairs: the preview, MP4 and reopened project use the chosen months and order once', async ({ page }) => {
  test.skip(!isTemplateReleased('pairs'), 'pairs is hidden from new work while its layout is being checked');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/zh-tw');
  await page.evaluate(() => localStorage.setItem('pw1.homeScreenSheetDismissed', '1'));
  await pickPhotos(page, await makePhotos(page, EIGHT));
  await choose(page, '雙月格');
  await choose(page, '月份分組');
  await choose(page, '移入第 4 張 · 5月 – 6月');
  await choose(page, '移入第 7 張 · 11月 – 12月');
  await choose(page, '完成');

  // Sample the top left of each photo on the completed page, away from the numbers.
  const final = [7, 2, 3, 5, 6, 8];
  const boxes = final.map((_, i) => ({ x: i % 2 ? 410 : 80, y: 310 + Math.floor(i / 2) * 320, width: 10, height: 10 }));
  const identify = (rgb: number[]) =>
    COLOURS.findIndex(colour => colour.every((value, c) => Math.abs(value - rgb[c]!) < 20)) + 1;
  const preview = () => page.getByTestId('preview-canvas').evaluate((canvas: HTMLCanvasElement, boxes) => {
    const ctx = canvas.getContext('2d')!;
    return boxes.map(({ x, y }) => Array.from(ctx.getImageData(x * 0.75, y * 0.75, 1, 1).data));
  }, boxes).then(colours => colours.map(identify));
  await expect.poll(preview).toEqual(final);

  const link = await make(page);
  const url = (await link.getAttribute('href'))!;
  const scan = await scanVideo(page, url, { colours: COLOURS, keep: [], still: 1 });
  // Only a photo on its way in can cover more than 10% of the page.
  const sequence: number[] = [];
  for (const { shares } of scan.frames) {
    const number = shares.findIndex(share => share > 0.1) + 1;
    if (number && number !== sequence.at(-1)) sequence.push(number);
  }
  expect(sequence).toEqual([1, 4, 7, 2, 3, 5, 6, 8]);
  const [frame] = await sampleFrames(page, url, [9.8], Object.fromEntries(boxes.entries()));
  expect(boxes.map((_, i) => identify(frame![i]!.rgb))).toEqual(final);

  await choose(page, '做新的');
  await page.getByRole('tab', { name: /草稿夾/ }).click();
  const row = page.getByTestId('history-row').first();
  await expect(row).toContainText('雙月格');
  await page.reload();
  await row.getByRole('button').first().click();
  await expect.poll(preview).toEqual(final);
  await choose(page, '月份分組');
  const order = page.getByRole('list', { name: '1月 – 2月', exact: true }).getByRole('button');
  await expect(order).toHaveText(['1', '4', '7定格']);
});

for (const [name, width, height] of [['年度電影', 1280, 720], ['來年呼喚', 720, 1280], ['年度片尾字幕', 1280, 720]] as const) {
  test(`${name}: exports a one-minute recap with the selected aspect ratio and music`, async ({ page }, testInfo) => {
    await page.goto('/zh-tw');
    await page.getByTestId('template-card').getByRole('button', { name: new RegExp(`^${name} 0:`) }).click();
    await pickPhotos(page, await makePhotos(page, SMALL), `用${name}模板選素材`);
    const length = page.getByRole('group', { name: '影片長度' });
    await expect(length.getByRole('button', { name: '60 秒', exact: true })).toHaveAttribute('aria-pressed', 'true');
    const auto = name === '年度電影' ? 18 : 12;
    await length.getByRole('button', { name: '自動 ' + auto + ' 秒' }).click();
    await expect(page.getByTestId('duration')).toContainText(`約 ${auto} 秒`);
    await length.getByRole('button', { name: '原版' }).click();
    await expect(length.getByRole('button', { name: '原版' })).toHaveAttribute('aria-pressed', 'true');
    for (const seconds of [30, 45, 60]) {
      await length.getByRole('button', { name: `${seconds} 秒` }).click();
      await expect(page.getByTestId('duration')).toContainText(`約 ${seconds} 秒`);
    }
    await expect(page.locator('time')).toContainText('/ 1:00');
    const link = await make(page);
    const downloading = page.waitForEvent('download');
    await link.click();
    const file = testInfo.outputPath('recap.mp4');
    await (await downloading).saveAs(file);
    const video = await probeMp4(await readFile(file));
    expect([video.width, video.height]).toEqual([width, height]);
    expect(video.frames).toBe(1800);
    expect(Math.abs(video.durationSec - 60)).toBeLessThan(0.1);
    expect(await video.audio?.getCodec()).toBe('aac');
    expect(Math.abs((await video.audio!.computeDuration()) - 60)).toBeLessThan(0.1);
  });
}

test('年度片尾字幕 keeps its clean default and supports an optional signature', async ({ page }) => {
  await page.goto('/zh-tw');
  await page.locator('[data-testid="template-card"][data-id="credits"]').getByRole('button').first().click();
  await pickPhotos(page, await makePhotos(page, SMALL), '用年度片尾字幕模板選素材');
  const edit = page.getByRole('button', { name: '文字', exact: true });
  await edit.click();
  const sheet = page.getByRole('dialog');
  const text = sheet.locator('#credits-text');
  const source = await text.inputValue();
  expect(source).toContain('SPECIAL THANKS');
  expect(source).not.toContain('@Your Name');
  await sheet.locator('#credits-name').fill('@旅人');
  const signed = `${source}\n\n@旅人`;
  await expect(text).toHaveValue(signed);
  await sheet.getByRole('button', { name: '完成' }).click();
  await edit.click();
  const reopened = page.getByRole('dialog');
  const reopenedText = reopened.locator('#credits-text');
  await expect(reopened.locator('#credits-name')).toHaveValue('旅人');
  await expect(reopenedText).toHaveValue(signed);
  await reopened.locator('#credits-name').fill('');
  await expect(reopenedText).toHaveValue(source);
  await reopened.locator('#credits-name').fill('旅人');
  await reopened.locator('details > summary').click();
  const custom = '旅途紀錄\n\n攝影\n小林\n\n謝謝一路同行的你';
  await reopenedText.fill(custom);
  await reopened.locator('#credits-year').fill('2028');
  await reopened.getByRole('button', { name: '完成' }).click();
  await edit.click();
  await page.getByRole('dialog').locator('details > summary').click();
  await expect(text).toHaveValue(custom);
  await expect(sheet.locator('#credits-year')).toHaveValue('2028');
  await sheet.locator('#credits-name').fill('旅人');
  await expect(text).toHaveValue(`${custom}\n\n@旅人`);
  await sheet.getByRole('button', { name: '完成' }).click();
  await edit.click();
  await expect(sheet.locator('#credits-name')).toHaveValue('旅人');
  await sheet.locator('#credits-name').fill('');
  await expect(text).toHaveValue(custom);
  await sheet.locator('details > summary').click();
  await sheet.getByRole('button', { name: /恢復|還原|重設/ }).click();
  await expect(text).toHaveValue(source);
  await expect(sheet.locator('#credits-year')).toHaveValue('2026');
});
