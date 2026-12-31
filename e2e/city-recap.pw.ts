import { expect, test } from '@playwright/test';
import { EIGHT, makeMany } from './fixtures/photos';

test('city-recap fills four quadrants, then a two-photo split before photo 10 takes full screen', async ({ page }) => {
  await page.goto('/zh-tw');
  const files = await makeMany(page, 12, EIGHT);
  await page.locator('[data-testid="template-card"][data-id="city-recap"]').getByRole('button').first().click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /模板選素材|選取照片或影片/ }).click();
  await (await chooser).setFiles(files);
  await page.locator('main[data-import-state="completed"]').waitFor({ state: 'attached', timeout: 30_000 });
  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'city-recap');
  await page.getByRole('button', { name: /^(?:素材|素材網格|照片網格)$/ }).and(page.locator('button[aria-pressed]')).click();
  const timeline = page.getByRole('button', { name: '時間軸', exact: true });
  if (await timeline.isVisible()) await timeline.click();

  // Top left, top right, bottom left, bottom right. Probe both sides of the horizontal seam.
  for (const [frame, slots] of [
    [104, [4, 0, 0, 0]], [116, [4, 0, 0, 0]], [117, [4, 5, 0, 0]],
    [129, [4, 5, 0, 0]], [130, [4, 5, 0, 6]], [142, [4, 5, 0, 6]],
    [143, [4, 5, 7, 6]], [148, [4, 5, 7, 6]], [153, [4, 5, 7, 6]],
    [154, [8, 8, 0, 0]], [155, [8, 8, 0, 0]], [167, [8, 8, 0, 0]],
    [168, [8, 8, 9, 9]], [179, [8, 8, 9, 9]], [180, [10, 10, 10, 10]],
  ] as const) {
    await page.getByRole('slider', { name: '時間軸定位', exact: true }).fill(String(frame));
    await expect(canvas).toHaveAttribute('data-frame', String(frame));
    const pixels = await canvas.evaluate(element => {
      const c = element as HTMLCanvasElement;
      const ctx = c.getContext('2d')!;
      return [0.48, 0.52].flatMap(y => [0.08, 0.92].map(x =>
        Array.from(ctx.getImageData(Math.floor(c.width * x), Math.floor(c.height * y), 1, 1).data.slice(0, 3))));
    });
    slots.forEach((slot, index) => {
      const colour = slot ? EIGHT[(slot - 1) % EIGHT.length]!.color : '#000000';
      const rgb = [1, 3, 5].map(offset => parseInt(colour.slice(offset, offset + 2), 16));
      const error = Math.max(...pixels[index]!.map((value, channel) => Math.abs(value - rgb[channel]!)));
      expect(error, `frame ${frame}, quadrant ${index}, expected photo ${slot}`).toBeLessThan(45);
    });
  }
});
