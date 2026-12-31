import { expect, test } from '@playwright/test';
import { pickPhotos } from './fixtures/photos';

const BLACK = -1;

test('愛情底片 opens with a sliding film strip and fills six cells on the beat', async ({ page }) => {
  await page.goto('/zh-tw');
  // Red identifies the input number, so every probe names the photo it hit.
  const images = await page.evaluate(() => Array.from({ length: 14 }, (_, id) => {
    const source = document.createElement('canvas');
    source.width = 180;
    source.height = 320;
    const ctx = source.getContext('2d')!;
    ctx.fillStyle = `rgb(${40 + 15 * id}, 90, 160)`;
    ctx.fillRect(0, 0, 180, 320);
    return source.toDataURL('image/png').split(',')[1]!;
  }));
  await page.locator('[data-testid="template-card"][data-id="love-film"]').getByRole('button').first().click();
  await pickPhotos(page, images.map((data, i) => ({
    name: `film-${i}.png`, mimeType: 'image/png', buffer: Buffer.from(data, 'base64'),
  })), /用愛情底片模板選(?:素材|照片)/);
  await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'love-film');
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
      return locations.map(([x, y]) => {
        const p = ctx.getImageData(el.width * x / 1080, el.height * y / 1920, 1, 1).data;
        return p[2]! < 40 ? -1 : Math.round((p[0]! - 40) / 15);
      });
    }, points);
  };

  // Top left to right, then bottom left to right.
  const cells = [[180, 235], [540, 235], [900, 235], [180, 1683], [540, 1683], [900, 1683]] as const;
  const now = [BLACK, BLACK, BLACK, BLACK, BLACK, BLACK];
  expect(await probe(0, cells)).toEqual(now);
  for (const [frame, cell, photo] of [
    [13, 0, 3], [38, 1, 4], [63, 2, 5], [79, 5, 6], [104, 4, 7], [129, 3, 8],
    [146, 0, 9], [171, 1, 10], [196, 2, 11], [213, 4, 12], [238, 3, 13],
  ] as const) {
    expect(await probe(frame - 1, cells), `before the beat at ${frame}`).toEqual(now);
    now[cell] = photo;
    expect(await probe(frame, cells), `on the beat at ${frame}`).toEqual(now);
  }
  expect(await probe(266, cells)).toEqual(now);

  // The strip carries photos 1, 2 and 3 through the middle, right to left.
  const strip = [[540, 660]] as const;
  expect(await probe(0, strip)).toEqual([0]);
  expect(await probe(130, strip)).toEqual([1]);
  expect(await probe(262, strip)).toEqual([2]);

  // The montage fades up from black. No opening photo may flash across the cut.
  const full = [[540, 700], [540, 1200]] as const;
  expect(await probe(267, full)).toEqual([BLACK, BLACK]);
  expect(await probe(300, full)).toEqual([3, 3]);
});
