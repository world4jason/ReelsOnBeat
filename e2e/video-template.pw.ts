import { expect, test } from '@playwright/test';
import { makePhotos, SMALL } from './fixtures/photos';
import { colourClip } from './helpers/mp4';

test('keeps the selected template and picked order for a video mixed with photos', async ({ page }) => {
  await page.goto('/zh-tw');
  const photos = await makePhotos(page, SMALL.slice(0, 2));
  const clip = await colourClip(page);
  const picked = [photos[0]!, clip, photos[1]!];

  await page.locator('[data-testid="template-card"][data-id="nest"]').getByRole('button').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /選取照片或影片|從相簿選照片|選照片|模板選素材/ }).click();
  await (await chooser).setFiles(picked);

  await expect(page.getByRole('button', { name: '3 個項目', exact: true })).toBeVisible();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'nest');
  await page.getByRole('button', { name: '3 個項目', exact: true }).click();
  await expect(page.getByTestId('photo-tile')).toHaveCount(3);
  await expect(page.getByTestId('photo-tile').evaluateAll((tiles) =>
    tiles.map((tile) => tile.getAttribute('data-name')),
  )).resolves.toEqual(picked.map((file) => file.name));
});
