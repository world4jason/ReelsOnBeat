import { expect, test } from '@playwright/test';
import { pickPhotos } from './fixtures/photos';

test('年度拼貼 fills clockwise and reveals one continuous photograph before each cut', async ({ page }) => {
  await page.goto('/zh-tw');
  // Red identifies the photo. Green and blue identify its source quadrant,
  // so four copies of a thumbnail cannot pass as one full-frame crop.
  const images = await page.evaluate(() => Array.from({ length: 12 }, (_, id) => {
    const source = document.createElement('canvas');
    source.width = 180;
    source.height = 320;
    const ctx = source.getContext('2d')!;
    for (const x of [0, 1]) for (const y of [0, 1]) {
      ctx.fillStyle = `rgb(${20 + 18 * id}, ${50 + 140 * x}, ${50 + 140 * y})`;
      ctx.fillRect(x * 90, y * 160, 90, 160);
    }
    return source.toDataURL('image/png').split(',')[1]!;
  }));
  await page.locator('[data-testid="template-card"][data-id="year-dump"]').getByRole('button').first().click();
  await pickPhotos(page, Array.from({ length: 140 }, (_, i) => ({
    name: `grid-${i}.png`, mimeType: 'image/png', buffer: Buffer.from(images[i % images.length]!, 'base64'),
  })), /用年度拼貼模板選照片/);
  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'year-dump');
  const scrubber = page.locator('input[type=range]').first();
  await expect(scrubber).toBeEnabled();
  const read = async (frame: number, offset = .12) => {
    await scrubber.evaluate((input: HTMLInputElement, value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, String(value));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, frame);
    await expect(canvas).toHaveAttribute('data-frame', String(frame));
    return canvas.evaluate((el: HTMLCanvasElement, inset) => {
      const ctx = el.getContext('2d')!;
      return ([[0, 0], [1, 0], [1, 1], [0, 1]] as const).map(([x, y]) => {
        const p = ctx.getImageData(el.width * (inset + x / 2), el.height * (inset + y / 2), 1, 1).data;
        return [Math.max(0, Math.round((p[0]! - 20) / 18)), Number(p[1]! > 120), Number(p[2]! > 120)];
      });
    }, offset);
  };
  {
    const start = 6, duration = 8;
    const at = (step: number) => 179 + Math.round((start + duration * step / 8) * .503 * 30);
    const filled = await read(at(3.5));
    expect(new Set(filled.map(cell => cell[0])).size).toBe(4);
    const merged = await read(at(7.5));
    expect(new Set(merged.map(cell => cell[0])).size).toBe(1);
    expect(merged.map(cell => cell.slice(1))).toEqual([[0, 0], [1, 0], [1, 1], [0, 1]]);
    expect(filled.map(cell => cell[0])).not.toContain(merged[0]![0]);
    for (let step = 0; step < 8; step++) {
      const cells = await read(at(step + .5));
      const count = step % 4 + 1;
      const target = step < 4 ? filled : merged;
      expect(cells.slice(0, count)).toEqual(target.slice(0, count));
      if (step < 3) expect(cells[count]).not.toEqual(filled[count]);
      if (step >= 4) expect(cells.slice(count)).toEqual(filled.slice(count));
    }
    expect(await read(at(8) - 1)).toEqual(merged);
    expect(await read(at(8) + 1)).not.toEqual(merged);
  }
  const frameAt = (beat: number) => 179 + Math.round(beat * .503 * 30);
  const ids = async (beat: number) => (await read(frameAt(beat))).map(cell => cell[0]!);
  expect(await ids(0)).toEqual([10, 10, 10, 10]);
  for (const [b, count] of [[30,4],[31,3],[32,1],[38,4],[39,4],[40,3],[41,2],[42,1],[47,4],[49,1],[56,1],[65,1],[66,1],[67,1],[68,1]] as const) {
    expect(new Set(await ids(b)).size, 'beat ' + b).toBe(count);
  }
  const diagonal = await ids(31);
  expect(diagonal[0]).toBe(diagonal[2]);
  const bottom = await ids(42);
  for (const [beat, corner] of [[39,2],[40,3],[41,0]] as const) expect((await ids(beat))[corner]).toBe(bottom[corner]);
  expect(await read(frameAt(48), .25)).toEqual(await read(frameAt(47), .25));
  expect((await read(frameAt(48), .44))[0]![0]).toBe((await ids(49))[0]);
  const prior = await ids(53), upper = await ids(54), lower = await ids(55);
  expect(await read(frameAt(54) - 1)).toEqual(await read(frameAt(53)));
  expect(upper[0]).toBe(upper[1]);
  expect(upper[0]).not.toBe(prior[0]);
  expect(upper.slice(2)).toEqual(prior.slice(2));
  expect(lower.slice(0, 2)).toEqual(upper.slice(0, 2));
  expect(lower[2]).toBe(lower[3]);
  expect(lower[2]).not.toBe(prior[2]);
  const left = await ids(58), right = await ids(57), joined = await ids(59);
  expect(left).toEqual([joined[0], right[1], right[2], joined[3]]);
  expect(joined[0]).not.toBe(right[0]);
  // Probe one exposed point on each layer, including after the next layer enters.
  for (const [beat, points] of [
    [18, [[.18, .15], [.465, .525], [.83, .84]]],
    [26, [[.83, .15], [.465, .525], [.18, .84]]],
    [61, [[.60, .49], [.20, .19], [.85, .84]]],
  ] as const) {
    const background = (await ids(beat - 1))[0]!;
    for (let step = 0; step < 3; step++) {
      await read(frameAt(beat + step));
      const actual = await canvas.evaluate((el: HTMLCanvasElement, probes) => {
        const ctx = el.getContext('2d')!;
        return probes.map(([x, y]) => Math.max(0, Math.round((ctx.getImageData(x * el.width, y * el.height, 1, 1).data[0]! - 20) / 18)));
      }, points);
      expect(actual, 'stack beat ' + (beat + step)).toEqual(points.map((_, i) => i <= step ? (background + i + 1) % 12 : background));
    }
    expect(new Set(await ids(beat + 3)).size).toBe(1);
  }
  const four = await ids(47);
  for (const [stage, corner] of [[44, 2], [45, 3], [46, 0]] as const) {
    expect((await ids(stage))[corner]).toBe(four[corner]);
  }
});
