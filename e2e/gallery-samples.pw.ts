import { expect, test } from '@playwright/test';
import { GALLERY_SAMPLES, PROMO_SAMPLES, UNSPLASH_SAMPLES } from '../src/config/samples';

test('each template has its own stock cover across shelves and filters', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/zh-tw');
  const cards = page.getByTestId('template-card');
  await expect(page.locator('canvas[data-live]').first()).toBeAttached();
  const covers = await cards.evaluateAll(nodes => nodes.map(node => ({
    id: node.getAttribute('data-id'),
    src: node.querySelector('img')?.getAttribute('data-gallery-sample'),
  })));
  const unique = new Map(covers.map(({ id, src }) => [id, src]));
  expect(unique.size).toBeGreaterThan(1);
  expect(new Set(unique.values()).size).toBe(unique.size);
  for (const { id, src } of covers) {
    expect(src).toMatch(/^s\d+$/);
    expect(src).toBe(unique.get(id));
  }
  await page.getByTestId('category-pill-take-me').click();
  const series = await cards.evaluateAll(nodes => nodes.map(node => [
    node.getAttribute('data-id'), node.querySelector('img')?.getAttribute('data-gallery-sample'),
  ] as const));
  expect(series.length).toBeGreaterThan(1);
  for (const [id, src] of series) expect(src).toBe(unique.get(id));
});

test('all stock pictures have a source and decode at their declared size', async ({ page }) => {
  await page.goto('/zh-tw/licenses');
  const sources = await page.locator('a[href^="https://unsplash.com/photos/"]').evaluateAll(
    links => links.map(link => link.getAttribute('href')),
  );
  expect(new Set(sources).size).toBe(UNSPLASH_SAMPLES.length);
  for (const sample of UNSPLASH_SAMPLES) expect(sources).toContain(sample.source);
  const promo = page.locator('section').filter({ hasText: '宣傳片照片 v31' });
  for (const sample of PROMO_SAMPLES) await expect(promo).toContainText(sample.original);
  expect(new Set(GALLERY_SAMPLES.map(sample => sample.id)).size).toBe(GALLERY_SAMPLES.length);
  const failures = await page.evaluate(async samples => {
    const broken = [];
    for (const { file, width, height } of samples) {
      const img = new Image();
      img.src = '/samples/' + file;
      await img.decode();
      if (img.naturalWidth !== width || img.naturalHeight !== height) broken.push(file);
    }
    return broken;
  }, GALLERY_SAMPLES);
  expect(failures).toEqual([]);
});
