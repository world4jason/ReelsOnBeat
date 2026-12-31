import { expect, test } from '@playwright/test';
import { pickPhotos } from './fixtures/photos';

/** Ink boxes measured on the 720 x 1280, 24 fps reference: top, bottom, left, right. */
const CARDS = [
  { frame: 10, box: [403, 472, 241, 384] }, // And
  { frame: 18, box: [403, 575, 241, 474] }, // + With
  { frame: 30, box: [403, 649, 238, 474] }, // + that
  { frame: 34, box: [403, 664, 238, 481] }, // + The
  { frame: 61, box: [403, 794, 238, 481] }, // + 2026
  { frame: 90, box: [403, 863, 238, 481] }, // + season...
  { frame: 103, box: [534, 620, 219, 502] }, // Comes
  { frame: 107, box: [534, 679, 215, 502] }, // + to
  { frame: 110, box: [534, 730, 215, 502] }, // + an
  { frame: 135, box: [534, 730, 215, 513] }, // + End.
  { frame: 145, box: [601, 661, 189, 338] }, // Good
  { frame: 165, box: [601, 679, 189, 521] }, // + night!
] as const;
const BLANK = [0, 5, 99, 100, 143, 144];
/** The first and last frame of several shots, and a frame inside the old crossfade. */
const MONTAGE = [170, 184, 185, 199, 200, 255, 259, 260, 420, 683, 684, 698];
const CUTS = [170, 185, 200, 215, 230, 246, 260, 276, 291, 306, 321, 336, 351, 366, 383, 398, 413, 428, 443, 458, 473,
  488, 503, 519, 534, 549, 564, 579, 594, 609, 624, 640, 655, 669, 684, 709];

test('這一季的結尾 follows the reference title cards and leaves the photos clear', async ({ page }) => {
  await page.goto('/zh-tw');
  const colour = (i: number) => [40 + i * 5, 200 - i * 4, 60 + (i % 5) * 35] as const;
  const images = await page.evaluate((colours) => colours.map(([r, g, b]) => {
    const canvas = document.createElement('canvas');
    canvas.width = 180;
    canvas.height = 320;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
    ctx.fillRect(0, 0, 180, 320);
    return canvas.toDataURL('image/png').split(',')[1]!;
  }), Array.from({ length: 35 }, (_, i) => colour(i)));
  await page.locator('[data-testid="template-card"][data-id="season-end"]').getByRole('button').first().click();
  await pickPhotos(page, images.map((image, i) => ({
    name: `season-${i + 1}.png`, mimeType: 'image/png', buffer: Buffer.from(image, 'base64'),
  })), /選(?:素材|照片)/);
  await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'season-end');
  const settings = page.getByRole('button', { name: '模板與配樂', exact: true });
  if (await settings.isVisible()) await settings.click();
  const original = page.getByRole('button', { name: '原版', exact: true });
  if (await original.isVisible()) await original.click();
  await expect(page.getByTestId('cut-length')).toHaveAttribute('data-frames', '709');

  const scrubber = page.locator('input[type=range]').first();
  await expect(scrubber).toBeEnabled();
  const seek = async (frame: number) => {
    await scrubber.evaluate((input: HTMLInputElement, value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, String(value));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, frame);
    await expect(canvas).toHaveAttribute('data-frame', String(frame));
    // The title cards are measured against the reference ink boxes, so the serif
    // must be the loaded face, not a fallback that happened to win the first draw.
    await page.evaluate(() => document.fonts.ready);
    await expect(canvas).toHaveAttribute('data-frame', String(frame));
  };
  /** The box around everything brighter than black, in the reference's pixels. */
  const inkBox = () => canvas.evaluate((el: HTMLCanvasElement) => {
    const { data, width, height } = el.getContext('2d')!.getImageData(0, 0, el.width, el.height);
    let [top, bottom, left, right] = [height, -1, width, -1];
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4]! < 70) continue;
      top = Math.min(top, y); bottom = Math.max(bottom, y);
      left = Math.min(left, x); right = Math.max(right, x);
    }
    return bottom < 0 ? null : [top, bottom, left, right].map(value => value * 720 / width);
  });

  for (const { frame, box } of CARDS) {
    await seek(frame);
    const seen = await inkBox();
    expect(seen, `frame ${frame} shows text`).not.toBeNull();
    seen!.forEach((value, side) => expect(Math.abs(value - box[side]!), `frame ${frame}, side ${side}: ${value}`).toBeLessThan(6));
  }
  for (const frame of BLANK) {
    await seek(frame);
    expect(await inkBox(), `frame ${frame} is black`).toBeNull();
  }
  for (const frame of MONTAGE) {
    await seek(frame);
    const want = colour(CUTS.findLastIndex(cut => frame >= cut));
    // Every pixel: a word, a tint, a shade or a crossfade would move at least one of them.
    const off = await canvas.evaluate((el: HTMLCanvasElement, rgb) => {
      const { data } = el.getContext('2d')!.getImageData(0, 0, el.width, el.height);
      let worst = 0;
      for (let i = 0; i < data.length; i++) if (i % 4 < 3) worst = Math.max(worst, Math.abs(data[i]! - rgb[i % 4]!));
      return worst;
    }, want);
    expect(off, `frame ${frame} is only its photo`).toBeLessThan(8);
  }
});
