import { expect, test, type Page } from '@playwright/test';
import { makePhotos, SMALL } from './fixtures/photos';
import { colourClip } from './helpers/mp4';

// One flat colour per photo, so a pixel tells which photo is on screen.
const COLOURS = ['#b03a2e', '#1f618d', '#1e8449', '#7d3c98', '#b9770e', '#18bcd0', '#e0559a', '#d4c21a'];
const rgb = (hex: string) => [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16));

async function open(page: Page, count: number, clipFirst = false, clipSeconds = 2) {
  await page.goto('/zh-tw');
  const files = await makePhotos(page, Array.from({ length: count }, (_, index) => ({
    ...SMALL[3]!, color: COLOURS[index % COLOURS.length]!,
  })));
  if (clipFirst) files[0] = await colourClip(page, 0, clipSeconds);
  await page.locator('[data-testid="template-card"][data-id="retro-play"]').getByRole('button').first().click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /選取照片或影片|從相簿選照片|選照片|模板選素材/ }).click();
  await (await chooser).setFiles(files);
  await page.locator('main[data-import-state="completed"]').waitFor({ state: 'attached', timeout: 30_000 });
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'retro-play');
  await page.getByRole('button', { name: /^(?:素材|素材網格|照片網格)$/ }).and(page.locator('button[aria-pressed]')).click();
  const toggle = page.getByRole('button', { name: '時間軸', exact: true });
  if (await toggle.isVisible()) await toggle.click();
  await expect(page.getByTestId('rendered-timeline')).toBeVisible();
}

/** Mean colour of a box given in the template's 1280×720 space. */
async function colourAt(page: Page, frame: number, x: number, y: number, size = 6) {
  const canvas = page.getByTestId('preview-canvas');
  await page.getByRole('slider', { name: '時間軸定位', exact: true }).fill(String(frame));
  await expect(canvas).toHaveAttribute('data-frame', String(frame));
  return canvas.evaluate((element, [left, top, side]) => {
    const target = element as HTMLCanvasElement;
    const scale = target.width / 1280;
    const box = Math.max(1, Math.round(side! * scale));
    const { data } = target.getContext('2d')!.getImageData(Math.round(left! * scale), Math.round(top! * scale), box, box);
    const sum = [0, 0, 0];
    for (let i = 0; i < data.length; i++) if (i % 4 < 3) sum[i % 4]! += data[i]!;
    return sum.map(value => value / (data.length / 4));
  }, [x, y, size]);
}

const near = (actual: number[], wanted: number[], tolerance = 30) =>
  actual.every((channel, index) => Math.abs(channel - wanted[index]!) <= tolerance);
/** The photo whose colour has the closest hue, for shots under a dark overlay. */
const nearestPhoto = (pixel: number[]) => {
  const unit = (value: number[]) => value.map(channel => channel / Math.hypot(...value));
  const scores = COLOURS.map(colour => unit(rgb(colour)).reduce((sum, channel, i) => sum + channel * unit(pixel)[i]!, 0));
  return scores.indexOf(Math.max(...scores));
};
const isRed = ([r, g, b]: number[]) => r! > 150 && g! < 70 && b! < 80;

test('retro-play follows the reference: N assembly, lights, four profiles, series page, then the player', async ({ page }) => {
  await open(page, 8);

  // The source assembles the red N on black before transitioning into light streaks.
  expect(near(await colourAt(page, 5, 100, 100), [0, 0, 0], 12)).toBe(true);
  expect(near(await colourAt(page, 5, 600, 360), [129, 0, 5], 30)).toBe(true);
  expect(near(await colourAt(page, 25, 640, 360), [229, 9, 20], 45)).toBe(true);
  expect(near(await colourAt(page, 119, 640, 360), [0, 0, 0], 12)).toBe(true);

  // Four profile tiles on black, one photo each.
  for (const [index, x] of [215, 446, 668, 897].entries()) {
    const pixel = await colourAt(page, 135, x, 270);
    expect(near(pixel, rgb(COLOURS[index]!)), `profile ${index + 1}: ${pixel}`).toBe(true);
  }
  expect(near(await colourAt(page, 135, 100, 360), [0, 0, 0], 12)).toBe(true);

  // Choosing Episode 2 opens a series page built on that photo.
  expect(nearestPhoto(await colourAt(page, 240, 1000, 300))).toBe(1);
  const play = await colourAt(page, 240, 196, 569, 3);
  expect(Math.min(...play), `Play button ${play}`).toBeGreaterThan(200);

  // Photos cut hard and carry the red progress bar.
  expect(near(await colourAt(page, 292, 1000, 300), rgb(COLOURS[2]!))).toBe(false);
  expect(near(await colourAt(page, 293, 1000, 300), rgb(COLOURS[2]!))).toBe(true);
  expect(isRed(await colourAt(page, 600, 143, 648, 2))).toBe(true);
  const rest = await colourAt(page, 600, 1130, 648, 2);
  expect(Math.min(...rest), `unplayed bar ${rest}`).toBeGreaterThan(150);
});

test('retro-play keeps its player moving forward through a full 60-second cut', async ({ page }) => {
  await open(page, 26);
  const length = Number(await page.getByTestId('cut-length').getAttribute('data-frames'));
  expect(length).toBe(1800);
  // Sample the bar near its middle: unplayed early, played late, and never back again.
  const played: boolean[] = [];
  for (const frame of [320, 700, 1000, 1250, 1500, 1799]) played.push(isRed(await colourAt(page, frame, 640, 648, 2)));
  expect(played).toEqual([false, false, false, true, true, true]);
  expect(isRed(await colourAt(page, 1799, 1125, 648, 2))).toBe(true);
});

test('retro-play selects the first profile when it is a clip', async ({ page }) => {
  await open(page, 8, true);
  // The clip is plain green, unlike the blue second photo.
  const [r, g, b] = await colourAt(page, 240, 1000, 300);
  expect(g! > r! + 40 && g! > b! + 40, `series page ${[r, g, b]}`).toBe(true);
  expect(near(await colourAt(page, 135, 446, 270), rgb(COLOURS[1]!))).toBe(true);
});

test('retro-play gives the photo after a four-second opening clip at least one beat', async ({ page }) => {
  await open(page, 8, true, 4);
  const spans = await page.getByTestId('rendered-timeline').locator('[data-photo-index="1"]').evaluateAll(nodes =>
    nodes.map(node => [Number(node.getAttribute('data-start-frame')), Number(node.getAttribute('data-end-frame'))]));
  const shot = spans.find(([start]) => start! > 293)!;
  expect(shot[1]! - shot[0]!, `player shot ${shot}`).toBeGreaterThanOrEqual(15);
});
