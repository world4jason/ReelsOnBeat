import { expect, test } from '@playwright/test';
import { pickPhotos } from './fixtures/photos';

test('在我身邊 follows the sung lyric and never loops its last line', async ({ page }) => {
  await page.goto('/zh-tw');
  const image = await page.evaluate(() => {
    const source = document.createElement('canvas');
    source.width = 180;
    source.height = 320;
    const ctx = source.getContext('2d')!;
    ctx.fillStyle = '#10203c';
    ctx.fillRect(0, 0, 180, 320);
    return source.toDataURL('image/png').split(',')[1]!;
  });
  await page.locator('[data-testid="template-card"][data-id="here-with-me"]').getByRole('button').first().click();
  await pickPhotos(page, Array.from({ length: 16 }, (_, i) => ({
    name: `photo-${i}.png`, mimeType: 'image/png', buffer: Buffer.from(image, 'base64'),
  })), /用在我身邊模板選(?:素材|照片)/);
  await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
  await expect(page.getByTestId('cut-length')).toHaveAttribute('data-frames', '1800');

  const canvas = page.getByTestId('preview-canvas');
  const scrubber = page.locator('input[type=range]').first();
  /** Horizontal extent of the gold letters in each line, in 1080-wide stage units. */
  const lines = async (frame: number) => {
    await scrubber.evaluate((input: HTMLInputElement, value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, String(value));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, frame);
    await expect(canvas).toHaveAttribute('data-frame', String(frame));
    return canvas.evaluate((el: HTMLCanvasElement) => {
      const { data, width, height } = el.getContext('2d')!.getImageData(0, 0, el.width, el.height);
      const extent = (top: number, bottom: number) => {
        let left = width, right = -1;
        for (let y = Math.ceil(top / 1920 * height); y < bottom / 1920 * height; y++) for (let x = 0; x < width; x++) {
          const at = (y * width + x) * 4;
          if (data[at]! - data[at + 2]! > 40) { left = Math.min(left, x); right = Math.max(right, x); }
        }
        return right < 0 ? null : [left / width * 1080, right / width * 1080];
      };
      return { top: extent(860, 893), big: extent(910, 980), low: extent(1000, 1030), any: extent(0, 1920) };
    });
  };

  expect((await lines(15)).any, 'the opening has no words').toBeNull();
  const first = await lines(45);
  expect(first.top).not.toBeNull();
  expect(first.big, 'the second word waits for its cue').toBeNull();
  const second = await lines(75);
  expect(second.big).not.toBeNull();
  expect(second.low).toBeNull();
  expect((await lines(105)).low, 'the finished phrase keeps all three lines').not.toBeNull();
  expect((await lines(222)).any, 'the phrase clears before the next one').toBeNull();

  // Left and right edges of the large word, measured on the reference video.
  for (const [frame, left, right] of [[105, 345, 731], [215, 363, 716], [300, 275, 807], [440, 255, 830],
    [525, 367, 716], [660, 378, 710], [770, 348, 738]] as const) {
    const { big } = await lines(frame);
    expect(Math.abs(big![0]! - left), `left edge at ${frame}: ${big}`).toBeLessThan(24);
    expect(Math.abs(big![1]! - right), `right edge at ${frame}: ${big}`).toBeLessThan(45);
  }
  expect((await lines(905)).any).not.toBeNull();
  for (const frame of [960, 1100, 1250, 1400, 1550, 1700, 1780]) {
    expect((await lines(frame)).any, `no repeated last line at ${frame}`).toBeNull();
  }
});
