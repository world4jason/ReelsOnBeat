import { expect, test, type Page } from '@playwright/test';

/** Bright, distinct colours, so that a pixel tells which photo it came from. */
const COLOURS = ['#e02020', '#20c040', '#2050e0', '#e0c020', '#c030c0', '#20c0c0'];
const rgb = (hex: string) => [1, 3, 5].map(at => Number.parseInt(hex.slice(at, at + 2), 16));

async function open(page: Page, count: number) {
  await page.goto('/zh-tw');
  const encoded = await page.evaluate((colours) => colours.map((color) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const context = canvas.getContext('2d')!;
    context.fillStyle = color;
    context.fillRect(0, 0, 64, 64);
    return canvas.toDataURL('image/jpeg', 0.95).split(',')[1]!;
  }), Array.from({ length: count }, (_, index) => COLOURS[index % COLOURS.length]!));
  const files = encoded.map((base64, index) => ({
    name: `plane-photo-${index + 1}.jpg`, mimeType: 'image/jpeg', buffer: Buffer.from(base64, 'base64'),
  }));
  await page.locator('[data-testid="template-card"][data-id="plane-window"]').getByRole('button').first().click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /選取照片或影片|從相簿選照片|選照片|模板選素材/ }).click();
  await (await chooser).setFiles(files);
  await page.locator('main[data-import-state="completed"]').waitFor({ state: 'attached', timeout: 20_000 });
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'plane-window');
  await page.getByRole('button', { name: /^(?:素材|素材網格|照片網格)$/ }).and(page.locator('button[aria-pressed]')).click();
  const timeline = page.getByRole('button', { name: '時間軸', exact: true });
  if (await timeline.isVisible()) await timeline.click();
  await expect(page.getByTestId('rendered-timeline')).toBeVisible();
  // A preview that is still playing would move on from the frame a test asks for.
  const pause = page.getByRole('button', { name: '播放／暫停', exact: true })
    .filter({ has: page.locator('span[aria-hidden="true"]') });
  if (await pause.isVisible()) await pause.click();
}

/** Reads points of the drawn frame. `x` and `y` are parts of the picture, 0 to 1. */
async function pixels(page: Page, frame: number, points: readonly (readonly [number, number])[]) {
  const canvas = page.getByTestId('preview-canvas');
  await page.getByRole('slider', { name: '時間軸定位', exact: true }).fill(String(frame));
  await expect(canvas).toHaveAttribute('data-frame', String(frame));
  return canvas.evaluate((element, at) => {
    const { width, height } = element as HTMLCanvasElement;
    const context = (element as HTMLCanvasElement).getContext('2d')!;
    return at.map(([x, y]) => Array.from(context.getImageData(Math.round(x * width), Math.round(y * height), 1, 1).data.slice(0, 3)));
  }, points);
}

const near = (actual: number[], expected: number[]) => actual.every((channel, index) => Math.abs(channel - expected[index]!) < 40);
const BLACK = [0, 0, 0];

test('plane-window opens as one photo seen through the plane, then the title, then the slit', async ({ page }) => {
  await open(page, 12);
  const first = rgb(COLOURS[0]!);
  const second = rgb(COLOURS[1]!);

  // Frame 60: the plane is at 39% to 71% of the height; the picture around it is black.
  const flying = await pixels(page, 60, [[0.5, 0.48], [0.1, 0.48], [0.9, 0.1]]);
  expect(near(flying[0]!, first), `inside the plane ${flying[0]}`).toBe(true);
  expect(near(flying[1]!, BLACK), `beside the plane ${flying[1]}`).toBe(true);
  expect(near(flying[2]!, BLACK), `above the plane ${flying[2]}`).toBe(true);

  // Seek back from a nonzero frame so the slider fires even when playback starts at 0.
  const cover = await pixels(page, 0, [[0.5, 0.35], [0.1, 0.35], [0.15, 0.66]]);
  expect(near(cover[0]!, first) && near(cover[1]!, BLACK) && near(cover[2]!, first), `cover ${cover}`).toBe(true);
  for (const frame of [3, 4]) {
    for (const point of await pixels(page, frame, [[0.5, 0.35], [0.15, 0.66], [0.5, 0.997]]))
      expect(near(point, BLACK), `frame ${frame} ${point}`).toBe(true);
  }
  const nose = await pixels(page, 5, [[0.5, 0.997], [0.5, 0.98]]);
  expect(near(nose[0]!, first) && near(nose[1]!, BLACK), `plane entry ${nose}`).toBe(true);

  // Frame 130: the plane has left and the title rests on the middle.
  const resting = await pixels(page, 130, [[0.5, 0.2], [0.02, 0.5], [0.5, 0.8]]);
  for (const point of resting) expect(near(point, BLACK), `around the title ${point}`).toBe(true);

  // Frame 180: the slit runs the whole width, and black remains above and below.
  const opening = await pixels(page, 180, [[0.02, 0.5], [0.98, 0.35], [0.02, 0.1], [0.98, 0.95]]);
  expect(near(opening[0]!, first) && near(opening[1]!, first), `slit ${opening}`).toBe(true);
  expect(near(opening[2]!, BLACK) && near(opening[3]!, BLACK), `outside the slit ${opening}`).toBe(true);

  // Frame 245: full picture. Frame 270: the second photo, with no tint.
  for (const [frame, colour] of [[245, first], [270, second]] as const) {
    for (const point of await pixels(page, frame, [[0.02, 0.02], [0.98, 0.98], [0.1, 0.5]]))
      expect(near(point, colour), `frame ${frame} ${point}`).toBe(true);
  }
});

test('plane-window wipes to the second photo once and keeps the caption to the last frame', async ({ page }) => {
  await open(page, 12);
  // Frame 262: the new photo is above the hot edge and the old one is still below it.
  const wipe = await pixels(page, 262, [[0.1, 0.2], [0.1, 0.8]]);
  expect(near(wipe[0]!, rgb(COLOURS[1]!)), `above the edge ${wipe[0]}`).toBe(true);
  expect(near(wipe[1]!, rgb(COLOURS[0]!)), `below the edge ${wipe[1]}`).toBe(true);

  const total = Number(await page.getByTestId('cut-length').getAttribute('data-frames'));
  expect(total).toBe(463);
  const canvas = page.getByTestId('preview-canvas');
  const whiteInCaption = async (frame: number) => {
    await page.getByRole('slider', { name: '時間軸定位', exact: true }).fill(String(frame));
    await expect(canvas).toHaveAttribute('data-frame', String(frame));
    return canvas.evaluate(element => {
      const { width, height } = element as HTMLCanvasElement;
      const { data } = (element as HTMLCanvasElement).getContext('2d')!
        .getImageData(Math.round(width * 0.4), Math.round(height * 0.48), Math.round(width * 0.2), Math.round(height * 0.05));
      let white = 0;
      for (let at = 0; at < data.length; at += 4) if (Math.min(data[at]!, data[at + 1]!, data[at + 2]!) > 200) white++;
      return white;
    });
  };
  expect(await whiteInCaption(250), 'no caption on the opening photo').toBe(0);
  for (const frame of [290, 400, total - 1]) expect(await whiteInCaption(frame), `caption at ${frame}`).toBeGreaterThan(20);
});
