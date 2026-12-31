import { expect, test } from '@playwright/test';
import { makeMany, pickPhotos } from './fixtures/photos';
import { colourClip } from './helpers/mp4';

test('one missing video bitmap callback does not block the rest of the preview', async ({ page }) => {
  await page.goto('/zh-tw');
  const clip = await colourClip(page);
  const photos = await makeMany(page, 60);
  await page.locator('[data-testid="template-card"][data-id="calling"]').getByRole('button').first().click();
  // Lose a single asynchronous callback on the real browser's preview path.
  await page.evaluate(() => {
    const create = window.createImageBitmap.bind(window);
    window.createImageBitmap = new Proxy(create, {
      apply(target, receiver, args) {
        const source = args[0];
        if (source instanceof HTMLCanvasElement && document.querySelector('[data-testid="preview-canvas"]')) {
          window.createImageBitmap = create;
          document.body.dataset.lostFrame = 'true';
          return new Promise<ImageBitmap>(() => {});
        }
        return Reflect.apply(target, receiver, args);
      },
    });
  });
  await pickPhotos(page, [clip, ...photos], /用來年呼喚模板選照片/);
  await expect(page.locator('body')).toHaveAttribute('data-lost-frame', 'true');
  const preview = page.getByTestId('preview-canvas');
  await expect(preview).toHaveAttribute('data-template', 'calling');
  await expect.poll(async () => Number(await preview.getAttribute('data-frame'))).toBeGreaterThan(60);
});
