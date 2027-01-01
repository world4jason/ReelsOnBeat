import { expect, test } from '@playwright/test';
import { makeMany, pickPhotos } from './fixtures/photos';
import { colourClip } from './helpers/mp4';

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
    // The narrow marker moves out of the probe as a cell zooms in.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 96, 18, 24);
    return source.toDataURL('image/png').split(',')[1]!;
  }));
  await page.locator('[data-testid="template-card"][data-id="year-dump"]').getByRole('button').first().click();
  await pickPhotos(page, Array.from({ length: 140 }, (_, i) => ({
    name: `grid-${i}.png`, mimeType: 'image/png', buffer: Buffer.from(images[i % images.length]!, 'base64'),
  })), /用年度拼貼模板選(?:素材|照片)/);
  await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'year-dump');
  await expect(page.getByRole('region', { name: '替換素材' })).toContainText('111 個素材');
  await expect(page.getByTestId('cut-length')).toHaveAttribute('data-frames', '1911');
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
        const p = ctx.getImageData(el.width * x, el.height * y, 1, 1).data;
        return [Math.max(0, Math.round((p[0]! - 20) / 18)), Number(p[1]! > 120), Number(p[2]! > 120)];
      });
    }, points);
  };
  const read = (frame: number, offset = .12) => probe(frame,
    [[offset, offset], [offset + .5, offset], [offset + .5, offset + .5], [offset, offset + .5]]);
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
  for (const [b, count] of [[30,4],[31,3],[32,1],[38,4],[39,4],[40,3],[41,2],[42,1],[47,4],[56,1],[65,1],[66,1],[67,1],[68,1]] as const) {
    expect(new Set(await ids(b)).size, 'beat ' + b).toBe(count);
  }
  // Clockwise probes: top-left, top-right, bottom-right, bottom-left.
  for (const [start, end, order] of [[632, 647, [50, 52, 51, 53]], [737, 768, [59, 62, 60, 61]]] as const) {
    const expected = order.map(n => (n - 1) % 12);
    for (const frame of [start, start + 2, end - 1]) {
      expect((await read(frame)).map(cell => cell[0])).toEqual(expected);
      const markers = await probe(frame, [[.045, .17], [.545, .17], [.545, .67], [.045, .67]]);
      expect(markers.map(pixel => pixel[0] === 13), 'aligned zoom at ' + frame)
        .toEqual(Array(4).fill(frame !== end - 1));
    }
  }
  expect(await ids(31)).toEqual([5, 3, 5, 4]); // 54 replaces 50 and 51 together.
  expect(await ids(32)).toEqual([5, 5, 5, 5]);
  const bottom = await ids(42);
  for (const [beat, corner] of [[39,2],[40,3],[41,0]] as const) expect((await ids(beat))[corner]).toBe(bottom[corner]);
  // Avoid sampling the colour seams of the test images.
  const center = [.45, .45] as const;
  const four = await ids(47);
  const points = [[.12, .12], [.88, .12], [.88, .88], [.12, .88], center, [.24, .56], [.26, .56]] as const;
  const centered = await probe(903, points);
  const fifth = centered[4]![0]!;
  expect(four).not.toContain(fifth);
  expect(centered.map(cell => cell[0])).toEqual([...four, fifth, four[3], fifth]);
  expect(await probe(917, points)).toEqual(centered);

  const background = (await ids(43))[0]!;
  for (let frame = 918; frame <= 923; frame++) {
    const edge = (924 - frame) / 24;
    const sample = await probe(frame, [[edge - .015, .56], [edge + .015, .56], center, [.98, .98]]);
    expect(sample.map(cell => cell[0]), 'zoom frame ' + frame).toEqual([background, fifth, fifth, background]);
  }
  for (const frame of [924, 932]) {
    const expanded = await probe(frame, [[.02, .02], [.98, .02], [.98, .98], [.02, .98], center]);
    expect(expanded.map(pixel => pixel[0])).toEqual(Array(5).fill(fifth));
  }
  expect((await probe(933, [center]))[0]![0]).toBe((fifth + 1) % 12);
  // The fixture cycles through twelve colours. Check the closing shots by input number.
  const expectShot = async (beat: number, ...inputs: number[]) => {
    const order = inputs.length === 1 ? Array(4).fill(inputs[0]) : inputs;
    expect(await ids(beat), 'closing beat ' + beat).toEqual(order.map(n => (n - 1) % 12));
  };
  for (const [first, last, start] of [[90,95,71],[101,105,81],[109,111,89],[1,2,92],[8,12,100],[15,22,107]]) {
    for (let n = first; n <= last; n++) await expectShot(start + n - first, n);
  }
  await expectShot(77, 96, 98, 97, 99);
  await expectShot(78, 96, 98, 97, 99);
  await expectShot(79, 100, 98, 100, 99);
  await expectShot(80, 100);
  await expectShot(94, 2, 2, 3, 2);
  await expectShot(95, 2, 2, 3, 4);
  await expectShot(96, 5, 2, 3, 4);
  await expectShot(97, 5, 6, 3, 4);
  expect((await probe(frameAt(98), [center]))[0]![0]).toBe((7 - 1) % 12);
  expect((await read(frameAt(100) - 1)).map(cell => cell[0])).toEqual(Array(4).fill((7 - 1) % 12));
  await expectShot(105, 13, 13, 12, 12);
  await expectShot(106, 13, 13, 14, 14);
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
    [86, [[.18, .15], [.465, .525], [.83, .84]]],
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
  for (const [stage, corner] of [[44, 2], [45, 3], [46, 0]] as const) {
    expect((await ids(stage))[corner]).toBe(four[corner]);
  }
});

test('年度拼貼 keeps a two-second clip moving through the first four-cell fill', async ({ page }) => {
  await page.goto('/zh-tw');
  const files = await makeMany(page, 80);
  files[28] = await colourClip(page);
  await page.locator('[data-testid="template-card"][data-id="year-dump"]').getByRole('button').first().click();
  await pickPhotos(page, files, /用年度拼貼模板選(?:素材|照片)/);

  await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toHaveAttribute('data-template', 'year-dump');
  const scrubber = page.locator('input[type=range]').first();
  const pixels = async (frame: number, points: readonly (readonly [number, number])[]) => {
    await scrubber.evaluate((input: HTMLInputElement, value) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, String(value));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, frame);
    await expect(canvas).toHaveAttribute('data-frame', String(frame));
    return canvas.evaluate((el: HTMLCanvasElement, locations) => {
      const ctx = el.getContext('2d')!;
      return locations.map(([x, y]) => [...ctx.getImageData(x * el.width, y * el.height, 1, 1).data]);
    }, points);
  };
  const closeTo = (rgb: number[], target: readonly number[]) => rgb.slice(0, 3).every((value, i) => Math.abs(value - target[i]!) < 45);

  expect(closeTo((await pixels(285, [[.1, .1]]))[0]!, [0, 0, 255])).toBe(true);
  const cells = await pixels(315, [[.1, .1], [.9, .1], [.9, .9], [.1, .9]]);
  expect(closeTo(cells[0]!, [0, 255, 0])).toBe(true);
  expect(closeTo(cells[1]!, [17, 122, 101])).toBe(true);
  expect(closeTo(cells[2]!, [176, 58, 46])).toBe(true);
  expect(closeTo(cells[3]!, [31, 97, 141])).toBe(true);
});
