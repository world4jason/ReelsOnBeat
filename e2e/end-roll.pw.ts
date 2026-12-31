import { expect, test } from '@playwright/test';
import { pickPhotos } from './fixtures/photos';

test('終幕名單 opens on the first photo inside the year, then cuts the credits on each beat', async ({ page }) => {
  await page.goto('/zh-tw');
  // The red channel identifies each flat photo.
  const images = await page.evaluate(() => Array.from({ length: 40 }, (_, id) => {
    const source = document.createElement('canvas');
    source.width = 180;
    source.height = 320;
    const ctx = source.getContext('2d')!;
    ctx.fillStyle = `rgb(${50 + 5 * id}, 200, 120)`;
    ctx.fillRect(0, 0, 180, 320);
    return source.toDataURL('image/png').split(',')[1]!;
  }));
  await page.locator('[data-testid="template-card"][data-id="end-roll"]').getByRole('button').first().click();
  await pickPhotos(page, images.map((image, i) => ({
    name: `clip-${i + 1}.png`, mimeType: 'image/png', buffer: Buffer.from(image, 'base64'),
  })), /用終幕名單模板選(?:素材|照片)/);
  await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'end-roll');
  const scrubber = page.locator('input[type=range]').first();
  await expect(scrubber).toBeEnabled();
  const probe = async (frame: number, points: readonly (readonly [number, number])[]) => {
    await scrubber.evaluate((input: HTMLInputElement, value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, String(value));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, frame);
    await expect(canvas).toHaveAttribute('data-frame', String(frame));
    return canvas.evaluate((el: HTMLCanvasElement, locations) => {
      const ctx = el.getContext('2d')!;
      return locations.map(([x, y]) => Array.from(
        ctx.getImageData(Math.round(el.width * x / 1080), Math.round(el.height * y / 1920), 1, 1).data.slice(0, 3)));
    }, points);
  };
  const isPhoto = (pixel: number[] | undefined, id: number) => {
    expect(Math.abs(pixel![0]! - (50 + 5 * id))).toBeLessThanOrEqual(2);
    expect(Math.abs(pixel![1]! - 200)).toBeLessThanOrEqual(3);
  };
  const corners = [[40, 60], [1040, 60], [40, 1860], [1040, 1860]] as const;
  // The foot of the leading 2 shows the first photo. Everything around it is black.
  for (const frame of [0, 30, 60, 100, 117]) {
    const [foot, ...around] = await probe(frame, [[270, 1075], ...corners, [540, 600], [540, 1400]]);
    isPhoto(foot, 0);
    for (const pixel of around) expect(Math.max(...pixel)).toBeLessThan(8);
  }
  // The year grows until the same photo fills the frame, which fades to black.
  for (const frame of [153, 162]) for (const pixel of await probe(frame, corners)) isPhoto(pixel, 0);
  for (const pixel of await probe(171, [...corners, [300, 900]])) expect(Math.max(...pixel)).toBeLessThan(8);
  // Hard cuts: compare neighbouring frames so the panel's tint does not matter.
  const panel = async (frame: number) => (await probe(frame, [[300, 700]]))[0]![0]!;
  for (const cut of [185, 199, 212, 619, 632]) {
    const [before, first, held] = [await panel(cut - 1), await panel(cut), await panel(cut + 3)];
    expect(first).toBeGreaterThan(before);
    expect(Math.abs(held - first)).toBeLessThanOrEqual(1);
  }
});
