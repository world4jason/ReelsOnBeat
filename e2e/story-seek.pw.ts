import { expect, test } from '@playwright/test';

for (const [width, height] of [[320, 568], [375, 667], [1366, 768]] as const) {
  test(`template preview seeks without switching templates at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/zh-tw');
    await page.locator('[data-testid="template-card"][data-id="photo-dump"]').getByRole('button').first().click();
    const viewer = page.getByRole('dialog');
    const slider = viewer.getByTestId('story-preview-seek');
    const aspect = viewer.getByTestId('story-aspect-ratio');
    await expect(aspect).toContainText('9:16');
    await expect(slider).toBeInViewport({ ratio: 1 });
    const canvas = viewer.locator('canvas[data-template="photo-dump"][data-live]').first();
    await expect(canvas).toBeVisible({ timeout: 15_000 });
    const frame = async () => Number(await canvas.getAttribute('data-frame', { timeout: 1500 }));
    await expect.poll(frame).toBeGreaterThan(0);
    const last = Number(await slider.getAttribute('max'));
    expect(last).toBe(63 * 30 - 1);
    const box = (await slider.boundingBox())!;
    const y = box.y + box.height / 2;
    const x = (fraction: number) => box.x + box.width * fraction;
    if (width < 951) await page.touchscreen.tap(x(0.6), y);
    else await page.mouse.click(x(0.6), y);
    await expect.poll(frame).toBeGreaterThan(last * 0.54);
    expect(await frame()).toBeLessThan(last * 0.72);
    await page.mouse.move(x(0.6), y);
    await page.mouse.down();
    await page.mouse.move(x(0.25), y, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => {
      const drawn = await frame();
      return drawn > last * 0.18 && drawn < last * 0.36;
    }).toBe(true);
    const after = await frame();
    await expect.poll(frame).toBeGreaterThan(after);
    await expect(slider).toHaveAttribute('max', String(last));
    await expect(viewer.getByTestId('story-template-range')).toContainText('純照片最多 92 張');
  });
}

test('desktop template strip fits complete cards when resized', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/zh-tw');
  await page.locator('[data-testid="template-card"][data-id="shibuya-night"]').getByRole('button').first().click();
  const viewer = page.getByRole('dialog');
  await expect(viewer.getByTestId('story-aspect-ratio')).toContainText('16:9');
  const cards = viewer.locator('button[data-template-index]');
  await expect(cards.first()).toBeAttached();
  for (const width of [1366, 1280, 1440]) {
    await page.setViewportSize({ width, height: 768 });
    await expect.poll(() => cards.evaluateAll(nodes => {
      const strip = nodes[0]!.parentElement!.getBoundingClientRect();
      const visible = nodes.map(node => node.getBoundingClientRect())
        .filter(rect => rect.right > strip.left + 1 && rect.left < strip.right - 1);
      return visible.length > 1 && visible.every(rect => rect.left >= strip.left - 1 && rect.right <= strip.right + 1);
    })).toBe(true);
  }
});
