import { expect, test } from '@playwright/test';
import { makeMany, pickPhotos } from './fixtures/photos';

test.use({ viewport: { width: 1480, height: 1024 }, isMobile: false, hasTouch: false });

for (const count of [6, 9, 15, 30]) {
  test(`album import can export with ${count} items without selecting a template`, async ({ page }) => {
    await page.goto('/zh-tw');
    await pickPhotos(page, await makeMany(page, count), /^從相簿選/);
    await expect(page.locator('article[data-photo-index]')).toHaveCount(count);
    await expect(page.getByRole('button', { name: '製作影片', exact: true })).toBeEnabled();
  });
}

test('sorting stays in the selected cut and deleting below its minimum blocks export', async ({ page }) => {
  await page.goto('/zh-tw');
  await pickPhotos(page, await makeMany(page, 6), /^從相簿選/);
  const choose = (name: string) => page.getByRole('button', { name, exact: true }).click();
  const tiles = page.locator('article[data-photo-index]');
  const canvas = page.getByTestId('preview-canvas');
  await choose('復古放映室');
  await expect(canvas).toHaveAttribute('data-template', 'retro-play');
  const title = page.getByRole('textbox').first();
  await title.fill('TRIP99');
  await title.press('Tab');
  const frames = await page.getByTestId('cut-length').getAttribute('data-frames');
  const first = tiles.first().locator('button').first();
  const thumb = await first.locator('img').getAttribute('src');
  await first.focus();
  await page.keyboard.press('Space');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Space');
  await expect(tiles.nth(1).locator('img')).toHaveAttribute('src', thumb!);
  await expect(canvas).toHaveAttribute('data-template', 'retro-play');
  await expect(page.getByTestId('cut-length')).toHaveAttribute('data-frames', frames!);
  await expect(title).toHaveValue('TRIP99');
  await choose('相簿快剪');
  await expect(canvas).toHaveAttribute('data-template', 'photo-dump');
  await expect(title).toHaveValue('TRIP99');
  await tiles.first().getByRole('button', { name: /刪除/ }).click();
  await expect(tiles).toHaveCount(5);
  await expect(page.locator('[data-empty-slot="6"]')).toBeVisible();
  await expect(page.getByRole('button', { name: '製作影片', exact: true })).toHaveCount(0);
});
