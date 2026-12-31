import { expect, test, type Locator, type Page } from '@playwright/test';
import { makePhotos, SMALL } from './fixtures/photos';

async function pickPhotos(page: Page, files: Awaited<ReturnType<typeof makePhotos>>) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /選取照片或影片|從相簿選照片|選照片|模板選素材/ }).click();
  await (await chooser).setFiles(files);
  await page.locator('main[data-import-state="completed"]').waitFor({ state: 'attached', timeout: 25_000 });
}

const openTimeline = async (page: Page) => {
  await page.getByRole('button', { name: /^(?:素材|素材網格|照片網格)$/ }).and(page.locator('button[aria-pressed]')).click();
  const pause = page.getByRole('button', { name: '播放／暫停', exact: true })
    .filter({ has: page.locator('span[aria-hidden="true"]') });
  if (await pause.isVisible()) await pause.click();
  const toggle = page.getByRole('button', { name: '時間軸', exact: true });
  if (await toggle.isVisible()) await toggle.click();
  await expect(page.getByTestId('rendered-timeline')).toBeVisible();
  return page.getByTestId('rendered-timeline');
};

const seekFrame = async (page: Page, frame: number) => {
  const canvas = page.getByTestId('preview-canvas');
  const scrubber = page.getByRole('slider', { name: '時間軸定位', exact: true });
  await scrubber.evaluate((input: HTMLInputElement, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, String(value));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, frame);
  await expect(canvas).toHaveAttribute('data-frame', String(frame));
};

const activeAt = async (timeline: Locator, frame: number) =>
  timeline.locator('[data-photo-index][data-start-frame][data-end-frame]').evaluateAll((nodes, at) =>
    nodes.filter(node => Number(node.getAttribute('data-start-frame')) <= at && at < Number(node.getAttribute('data-end-frame')))
      .map(node => Number(node.getAttribute('data-photo-index'))), frame);

type Corners = { tl: number[]; tr: number[]; br: number[]; bl: number[] };

const readCorners = async (canvas: Locator): Promise<Corners> =>
  canvas.evaluate((element) => {
    const context = (element as HTMLCanvasElement).getContext('2d')!;
    const { width, height } = element as HTMLCanvasElement;
    const at = (fx: number, fy: number) =>
      Array.from(context.getImageData(Math.round(width * fx), Math.round(height * fy), 1, 1).data.slice(0, 3));
    return {
      tl: at(0.08, 0.08),
      tr: at(0.92, 0.08),
      br: at(0.92, 0.92),
      bl: at(0.08, 0.92),
    };
  });

const hexToRgb = (hex: string) => [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16));
const isDark = (pixel: number[]) => pixel.every(channel => channel < 28);
const matchesHex = (pixel: number[], hex: string, tolerance = 48) =>
  hexToRgb(hex).every((channel, index) => Math.abs(pixel[index]! - channel) < tolerance);

const PALETTE = [
  '#c82820', // 0: red (TL)
  '#1c943c', // 1: green (TR)
  '#1b5ec8', // 2: blue (BR)
  '#8e28b4', // 3: purple (BL)
  '#d8b818', // 4: yellow (full-screen reveal / shot 5)
  '#18b4b4', // 5: cyan
  '#c82878', // 6: magenta
  '#188868', // 7: teal
] as const;

test('vlog-three opens clockwise, peels away to photo 5, flashes into photo 8, and fades only at the final cut end', async ({ page }) => {
  await page.goto('/zh-tw');
  const photos = await makePhotos(page, Array.from({ length: 30 }, (_, index) => ({
    ...SMALL[index % SMALL.length]!,
    color: PALETTE[index % PALETTE.length]!,
  })));
  await page.locator('[data-testid="template-card"][data-id="vlog-three"]').getByRole('button').first().click();
  await pickPhotos(page, photos);

  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'vlog-three');
  await expect(page.getByTestId('cut-length')).toHaveAttribute('data-frames', '1046');
  const timeline = await openTimeline(page);

  await seekFrame(page, 0);
  expect(await activeAt(timeline, 0)).toEqual([]);
  let corners = await readCorners(canvas);
  expect([corners.tl, corners.tr, corners.br, corners.bl].every(isDark), `F000 should be dark: ${JSON.stringify(corners)}`).toBe(true);

  await seekFrame(page, 13);
  expect(await activeAt(timeline, 13)).toEqual([0]);
  corners = await readCorners(canvas);
  expect(matchesHex(corners.tl, PALETTE[0])).toBe(true);
  expect([corners.tr, corners.br, corners.bl].every(isDark)).toBe(true);

  await seekFrame(page, 31);
  expect(await activeAt(timeline, 31)).toEqual([0, 1]);
  corners = await readCorners(canvas);
  expect(matchesHex(corners.tl, PALETTE[0])).toBe(true);
  expect(matchesHex(corners.tr, PALETTE[1])).toBe(true);
  expect([corners.br, corners.bl].every(isDark)).toBe(true);

  await seekFrame(page, 48);
  expect(await activeAt(timeline, 48)).toEqual([0, 1, 2]);
  corners = await readCorners(canvas);
  expect(matchesHex(corners.br, PALETTE[2])).toBe(true);
  expect(isDark(corners.bl)).toBe(true);

  await seekFrame(page, 66);
  expect(await activeAt(timeline, 66)).toEqual([0, 1, 2, 3]);
  corners = await readCorners(canvas);
  expect(matchesHex(corners.tl, PALETTE[0])).toBe(true);
  expect(matchesHex(corners.tr, PALETTE[1])).toBe(true);
  expect(matchesHex(corners.br, PALETTE[2])).toBe(true);
  expect(matchesHex(corners.bl, PALETTE[3])).toBe(true);

  // Clockwise peel-away uncovers full-screen photo 5 (yellow) behind the grid.
  await seekFrame(page, 84);
  expect(await activeAt(timeline, 84)).toEqual([1, 2, 3, 4]);
  corners = await readCorners(canvas);
  expect(matchesHex(corners.tl, PALETTE[4])).toBe(true);
  expect(matchesHex(corners.tr, PALETTE[1])).toBe(true);
  expect(matchesHex(corners.br, PALETTE[2])).toBe(true);
  expect(matchesHex(corners.bl, PALETTE[3])).toBe(true);

  await seekFrame(page, 102);
  expect(await activeAt(timeline, 102)).toEqual([2, 3, 4]);
  corners = await readCorners(canvas);
  expect(matchesHex(corners.tl, PALETTE[4])).toBe(true);
  expect(matchesHex(corners.tr, PALETTE[4])).toBe(true);
  expect(matchesHex(corners.br, PALETTE[2])).toBe(true);
  expect(matchesHex(corners.bl, PALETTE[3])).toBe(true);

  await seekFrame(page, 120);
  expect(await activeAt(timeline, 120)).toEqual([3, 4]);
  corners = await readCorners(canvas);
  expect(matchesHex(corners.br, PALETTE[4])).toBe(true);
  expect(matchesHex(corners.bl, PALETTE[3])).toBe(true);

  await seekFrame(page, 137);
  expect(await activeAt(timeline, 137)).toEqual([4]);
  corners = await readCorners(canvas);
  expect([corners.tl, corners.tr, corners.br, corners.bl].every(pixel => matchesHex(pixel, PALETTE[4]))).toBe(true);

  // Warm film-burn peak at F225 and cut to photo 8 (teal) at F226.
  await seekFrame(page, 225);
  expect(await activeAt(timeline, 225)).toEqual([6]);
  corners = await readCorners(canvas);
  expect(corners.tl[0]!, `F225 flash red ${corners.tl}`).toBeGreaterThan(220);
  expect(corners.tl[1]!, `F225 flash green ${corners.tl}`).toBeGreaterThan(205);

  await seekFrame(page, 229);
  expect(await activeAt(timeline, 229)).toEqual([7]);
  corners = await readCorners(canvas);
  expect(matchesHex(corners.tl, PALETTE[7])).toBe(true);

  // Extended cut must NOT fade to black at native end F1010, only at true end F1045.
  await seekFrame(page, 1010);
  corners = await readCorners(canvas);
  expect(isDark(corners.tl), `F1010 should stay visible in extended cut: ${corners.tl}`).toBe(false);

  await seekFrame(page, 1045);
  corners = await readCorners(canvas);
  expect(isDark(corners.tl), `F1045 should fade to black: ${corners.tl}`).toBe(true);
});

test('vlog-two fills all four clockwise cells including lower-left before cutting to photo 5', async ({ page }) => {
  await page.goto('/zh-tw');
  const photos = await makePhotos(page, Array.from({ length: 10 }, (_, index) => ({
    ...SMALL[index % SMALL.length]!,
    color: PALETTE[index % PALETTE.length]!,
  })));
  await page.locator('[data-testid="template-card"][data-id="vlog-two"]').getByRole('button').first().click();
  await pickPhotos(page, photos);

  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'vlog-two');
  await expect(page.getByTestId('cut-length')).toHaveAttribute('data-frames', '346');
  const timeline = await openTimeline(page);

  await seekFrame(page, 0);
  expect(await activeAt(timeline, 0)).toEqual([]);
  let corners = await readCorners(canvas);
  expect([corners.tl, corners.tr, corners.br, corners.bl].every(isDark)).toBe(true);

  await seekFrame(page, 6);
  expect(await activeAt(timeline, 6)).toEqual([0]);
  corners = await readCorners(canvas);
  expect(matchesHex(corners.tl, PALETTE[0])).toBe(true);
  expect([corners.tr, corners.br, corners.bl].every(isDark)).toBe(true);

  await seekFrame(page, 15);
  expect(await activeAt(timeline, 15)).toEqual([0, 1]);
  corners = await readCorners(canvas);
  expect(matchesHex(corners.tr, PALETTE[1])).toBe(true);
  expect([corners.br, corners.bl].every(isDark)).toBe(true);

  await seekFrame(page, 25);
  expect(await activeAt(timeline, 25)).toEqual([0, 1, 2]);
  corners = await readCorners(canvas);
  expect(matchesHex(corners.br, PALETTE[2])).toBe(true);
  expect(isDark(corners.bl)).toBe(true);

  await seekFrame(page, 34);
  expect(await activeAt(timeline, 34)).toEqual([0, 1, 2, 3]);
  corners = await readCorners(canvas);
  expect(matchesHex(corners.tl, PALETTE[0])).toBe(true);
  expect(matchesHex(corners.tr, PALETTE[1])).toBe(true);
  expect(matchesHex(corners.br, PALETTE[2])).toBe(true);
  expect(matchesHex(corners.bl, PALETTE[3])).toBe(true);

  await seekFrame(page, 53);
  expect(await activeAt(timeline, 53)).toEqual([4]);
  corners = await readCorners(canvas);
  expect([corners.tl, corners.tr, corners.br, corners.bl].every(pixel => matchesHex(pixel, PALETTE[4]))).toBe(true);

  await seekFrame(page, 345);
  corners = await readCorners(canvas);
  expect(isDark(corners.tl)).toBe(true);
});
