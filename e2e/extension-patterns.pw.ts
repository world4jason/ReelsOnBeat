import { expect, test, type Locator, type Page } from '@playwright/test';
import { makePhotos, pickPhotos, SMALL } from './fixtures/photos';
import { colourClip } from './helpers/mp4';

const openTimeline = async (page: Page) => {
  const toggle = page.getByRole('button', { name: '時間軸', exact: true });
  if (await toggle.isVisible()) await toggle.click();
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
  await page.goto('/zh-tw');
  const palette = ['#b03a2e', '#1f618d', '#1e8449', '#7d3c98', '#b9770e', '#117a65'];
  const originals = await makePhotos(page, Array.from({ length: 38 }, (_, index) => ({
    ...SMALL[index % SMALL.length]!, color: palette[index % palette.length]!,
  })));
  const clip = await colourClip(page, 45);
  await page.locator('[data-testid="template-card"][data-id="pairs"]').getByRole('button').first().click();
  await pickPhotos(page, [...originals, clip], '用雙月格模板選照片');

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

test('DtMF keeps its deliberate matched grid reveal when an extra photo is appended', async ({ page }) => {
  await page.goto('/zh-tw');
  const photos = await makePhotos(page, Array.from({ length: 13 }, (_, index) => SMALL[index % SMALL.length]!));
  await page.locator('[data-testid="template-card"][data-id="dtmf-grid"]').getByRole('button').first().click();
  await pickPhotos(page, photos, '用九宮回憶模板選照片');

  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'dtmf-grid');
  await expect(page.getByTestId('cut-length')).toHaveAttribute('data-frames', '585');
  const timeline = await openTimeline(page);
  await expect.poll(() => activeAt(timeline, 147)).toHaveLength(12);
  await expect.poll(() => activeAt(timeline, 275)).toHaveLength(1);
  await expect.poll(() => activeAt(timeline, 569)).toContain(12);
});

test('Shibuya assigns a near-exact beat clip one beat and samples it at source speed', async ({ page }) => {
  await page.goto('/zh-tw');
  const photos = await makePhotos(page, Array.from({ length: 9 }, (_, index) => SMALL[index % SMALL.length]!));
  const clip = await colourClip(page, 50, 2.215);
  await page.locator('[data-testid="template-card"][data-id="shibuya-night"]').getByRole('button').first().click();
  await pickPhotos(page, [...photos, clip], '用澀谷之夜模板選照片');

  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'shibuya-night');
  await expect(page.getByTestId('cut-length')).toHaveAttribute('data-frames', '617');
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
    await pickPhotos(page, photos, `用${item.name}模板選照片`);
    await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', item.id);
    const timeline = await openTimeline(page);
    for (const index of item.indices) {
      const spans = await spansFor(timeline, index);
      expect(Math.max(...spans), `photo ${index + 1} timeline spans ${spans}`).toBeGreaterThanOrEqual(18);
    }
  });
}
