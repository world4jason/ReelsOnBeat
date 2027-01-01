import { expect, test, type Locator, type Page } from '@playwright/test';
import { makeMany, makePhotos, SMALL } from './fixtures/photos';
import { colourClip } from './helpers/mp4';
import { isTemplateReleased } from '../src/templates/release-status';

async function pickPhotos(page: Page, files: Awaited<ReturnType<typeof makePhotos>>) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /選取照片或影片|從相簿選照片|選照片|模板選素材/ }).click();
  await (await chooser).setFiles(files);
  await page.locator('main[data-import-state="completed"]').waitFor({ state: 'attached', timeout: 20_000 });
}

const openTimeline = async (page: Page) => {
  await page.getByRole('button', { name: /^(?:素材|素材網格|照片網格)$/ }).and(page.locator('button[aria-pressed]')).click();
  const toggle = page.getByRole('button', { name: '時間軸', exact: true });
  if (await toggle.isVisible()) await toggle.click();
  await expect(page.getByTestId('rendered-timeline')).toBeVisible();
  return page.getByTestId('rendered-timeline');
};

const seekFrame = async (page: Page, frame: number) => {
  const canvas = page.getByTestId('preview-canvas');
  await page.getByRole('slider', { name: '時間軸定位', exact: true }).fill(String(frame));
  await expect(canvas).toHaveAttribute('data-frame', String(frame));
};

const activeAt = async (timeline: Locator, frame: number) =>
  timeline.locator('[data-photo-index][data-start-frame][data-end-frame]').evaluateAll((nodes, at) =>
    nodes.filter(node => Number(node.getAttribute('data-start-frame')) <= at && at < Number(node.getAttribute('data-end-frame')))
      .map(node => Number(node.getAttribute('data-photo-index'))), frame);

const spansFor = async (timeline: Locator, photoIndex: number) =>
  timeline.locator(`[data-photo-index="${photoIndex}"]`).evaluateAll(nodes =>
    nodes.map(node => Number(node.getAttribute('data-end-frame')) - Number(node.getAttribute('data-start-frame'))));

test('pairs appends a moving photo into its final visual cell at source speed', async ({ page }) => {
  test.skip(!isTemplateReleased('pairs'), 'pairs is hidden from new work while its layout is being checked');
  await page.goto('/zh-tw');
  const palette = ['#b03a2e', '#1f618d', '#1e8449', '#7d3c98', '#b9770e', '#117a65'];
  const originals = await makePhotos(page, Array.from({ length: 38 }, (_, index) => ({
    ...SMALL[index % SMALL.length]!, color: palette[index % palette.length]!,
  })));
  const clip = await colourClip(page, 45);
  await page.locator('[data-testid="template-card"][data-id="pairs"]').getByRole('button').first().click();
  await pickPhotos(page, [...originals, clip]);

  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'pairs');
  const totalFrames = page.getByTestId('cut-length').getAttribute('data-frames');
  expect(Number(await totalFrames)).toBeGreaterThan(300);
  expect(Number(await totalFrames)).toBeLessThanOrEqual(1800);
  const timeline = await openTimeline(page);
  await seekFrame(page, 350);
  const colors = await canvas.evaluate((element): { first: number[]; last: number[] } => {
    const context = (element as HTMLCanvasElement).getContext('2d')!;
    const at = (x: number, y: number) => Array.from(context.getImageData(x, y, 1, 1).data.slice(0, 3));
    return { first: at(60, 230), last: at(310, 713) };
  });
  expect(colors.last[1]!, `final cell pixel ${colors.last}`).toBeGreaterThan(colors.last[2]! + 45);
  const first = [1, 3, 5].map(index => Number.parseInt(palette[5]!.slice(index, index + 2), 16));
  expect(colors.first.every((channel, index) => Math.abs(channel - first[index]!) < 35),
    `the first cell should still show photo 6, got ${colors.first}`).toBe(true);
  expect(await activeAt(timeline, 350)).toContain(38);
});

test('DtMF follows the reference story, then continues with new photos in order', async ({ page }) => {
  await page.goto('/zh-tw');
  const photos = await makePhotos(page, Array.from({ length: 27 }, (_, index) => SMALL[index % SMALL.length]!));
  await page.locator('[data-testid="template-card"][data-id="dtmf-grid"]').getByRole('button').first().click();
  await pickPhotos(page, photos);

  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'dtmf-grid');
  // Two extra photos replay the first two story beats before the closing fade.
  await expect(page.getByTestId('cut-length')).toHaveAttribute('data-frames', '600');
  const timeline = await openTimeline(page);
  const visible = async (frame: number) => (await activeAt(timeline, frame)).sort((x, y) => x - y);
  await expect.poll(() => visible(146)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  await expect.poll(() => visible(147)).toEqual([9]);
  await expect.poll(() => visible(210)).toEqual([9, 10, 11, 12, 13]);
  await expect.poll(() => visible(346)).toEqual([14, 15, 16, 17, 18, 19, 20]);
  await expect.poll(() => visible(517)).toEqual([23]);
  await expect.poll(() => visible(518)).toEqual([24]);
  await expect.poll(() => visible(533)).toEqual([24, 25]);
  await expect.poll(() => visible(549)).toEqual([26]);
  await expect.poll(() => visible(599)).toEqual([26]);
});

test('City Moments opens on three stacked rows, then fills a 2x2 grid', async ({ page }) => {
  await page.goto('/zh-tw');
  const palette = ['#c0392b', '#1f618d', '#1e8449', '#b9770e', '#7d3c98', '#117a65', '#d35fb7', '#808b96'];
  const photos = await makePhotos(page, Array.from({ length: 12 }, (_, index) => ({
    ...SMALL[index % SMALL.length]!, color: palette[index % palette.length]!,
  })));
  await page.locator('[data-testid="template-card"][data-id="city-moments"]').getByRole('button').first().click();
  await pickPhotos(page, photos);

  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'city-moments');
  const timeline = await openTimeline(page);
  // Sample away from the title: left column at the height of each row, then the grid corners.
  const spots = { top: [.1, .1], middle: [.1, .55], bottom: [.1, .9], topRight: [.9, .1], bottomRight: [.9, .9] } as const;
  const colours = () => canvas.evaluate((element, points) => {
    const target = element as HTMLCanvasElement;
    const context = target.getContext('2d')!;
    return points.map(([x, y]) => Array.from(context.getImageData(Math.round(x * target.width), Math.round(y * target.height), 1, 1).data.slice(0, 3)));
  }, Object.values(spots));
  const rgb = (index: number | null) => index === null ? [0, 0, 0]
    : [1, 3, 5].map(at => Number.parseInt(palette[index]!.slice(at, at + 2), 16));
  const shows = async (frame: number, expected: readonly (number | null)[]) => {
    await seekFrame(page, frame);
    await expect.poll(async () => (await colours()).every((colour, spot) =>
      colour.every((channel, at) => Math.abs(channel - rgb(expected[spot]!)[at]!) < 35)), { message: `frame ${frame}` }).toBe(true);
  };
  await shows(3, [null, null, null, null, null]);
  await shows(13, [0, null, null, 0, null]);
  await shows(28, [0, 1, null, 0, null]);
  await shows(44, [0, 1, 2, 0, 2]);
  await shows(75, [0, 1, 2, 0, 2]);
  await shows(76, [3, null, null, null, null]);
  await shows(92, [3, null, null, null, 4]);
  await shows(108, [3, 5, 5, null, 4]);
  await shows(139, [3, 5, 5, 6, 4]);
  // Seeking needs a change, so return to the opening flash last.
  await shows(0, [0, 1, 2, 0, 2]);
  await expect.poll(() => activeAt(timeline, 140)).toEqual([7]);
});

for (const item of [
  { id: 'city-moments', count: 33, frames: 1830 },
  { id: 'thank-year', count: 61, frames: 1833 },
]) {
  test(`${item.id} keeps its over-minute mother length and caps imports at N`, async ({ page }) => {
    await page.goto('/zh-tw');
    const card = page.locator(`[data-testid="template-card"][data-id="${item.id}"]`);
    await expect(card.getByTestId('template-media-range')).toContainText(`固定 ${item.count} 個素材`);
    await card.getByRole('button').first().click();
    await pickPhotos(page, await makeMany(page, item.count + 1));

    await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', item.id);
    await expect(page.getByRole('region', { name: '替換素材' })).toContainText(`${item.count} 個素材`);
    await expect(page.getByTestId('cut-length')).toHaveAttribute('data-frames', String(item.frames));
    await expect(page.getByTestId('media-range-summary')).toHaveAttribute('data-short', 'false');
  });
}

test('Shibuya assigns a near-exact beat clip one beat and samples it at source speed', async ({ page }) => {
  await page.goto('/zh-tw');
  const photos = await makePhotos(page, Array.from({ length: 9 }, (_, index) => SMALL[index % SMALL.length]!));
  const clip = await colourClip(page, 50, 2.215);
  await page.locator('[data-testid="template-card"][data-id="shibuya-night"]').getByRole('button').first().click();
  await pickPhotos(page, [...photos, clip]);

  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'shibuya-night');
  await expect(page.getByTestId('cut-length')).toHaveAttribute('data-frames', '617');
  await openTimeline(page);
  await seekFrame(page, 601);
  const pixel = await canvas.evaluate((element): number[] => {
    const context = (element as HTMLCanvasElement).getContext('2d')!;
    return Array.from(context.getImageData(40, 40, 1, 1).data.slice(0, 3));
  });
  expect(pixel[1]!, `green source frame pixel ${pixel}`).toBeGreaterThan(pixel[0]! + 70);
  expect(pixel[1]!).toBeGreaterThan(pixel[2]! + 50);
});

for (const item of [
  { id: 'sticker', name: '貼紙', count: 24, indices: [7, 20, 23] },
  { id: 'pile', name: '照片堆', count: 24, indices: [13] },
]) {
  test(`${item.id} keeps each short authored appearance for a full beat`, async ({ page }) => {
    await page.goto('/zh-tw');
    const photos = await makePhotos(page, Array.from({ length: item.count }, (_, index) => ({
      ...SMALL[index % SMALL.length]!,
    })));
    await page.locator(`[data-testid="template-card"][data-id="${item.id}"]`).getByRole('button').first().click();
    await pickPhotos(page, photos);
    await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', item.id);
    const timeline = await openTimeline(page);
    for (const index of item.indices) {
      const spans = await spansFor(timeline, index);
      expect(spans.length).toBeGreaterThan(0);
      expect(Math.min(...spans), `photo ${index + 1} timeline spans ${spans}`).toBeGreaterThanOrEqual(18);
    }
  });
}
