import { expect, test } from '@playwright/test';
import { makePhotos, pickPhotos, SMALL } from './fixtures/photos';

test('framing edits can be staged across media, applied together, or discarded together', async ({ page }) => {
  await page.goto('/zh-tw');
  const skip = page.getByRole('button', { name: '略過教學' });
  if (await skip.isVisible()) await skip.click();
  await pickPhotos(page, await makePhotos(page, SMALL));
  await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
  if (await skip.isVisible()) await skip.click();
  const open = page.getByRole('button', { name: /構圖/ });
  await open.first().click();
  const dialog = page.getByRole('dialog', { name: '調整構圖' });
  const zoom = dialog.getByTestId('framing-zoom-value');
  const slider = dialog.locator('input[type="range"]').first();
  const next = dialog.getByRole('button', { name: '下一個素材' });
  const previous = dialog.getByRole('button', { name: '上一個素材' });

  await expect(dialog).toContainText('1 / 6');
  const frame = dialog.getByTestId('framing-frame');
  const frameBox = (await frame.boundingBox())!;
  const size = page.viewportSize()!.width > 760 ? 64 : 48;
  for (const arrow of [previous, next]) {
    const box = (await arrow.boundingBox())!;
    expect(box.width).toBe(size);
    expect(box.height).toBe(size);
    expect(Math.abs(box.y + box.height / 2 - frameBox.y - frameBox.height / 2)).toBeLessThan(1);
    const center = box.x + box.width / 2;
    if (arrow === previous) expect(center).toBeLessThan(frameBox.x + frameBox.width / 2);
    else expect(center).toBeGreaterThan(frameBox.x + frameBox.width / 2);
  }
  await slider.press('End');
  await expect(zoom).toHaveText('500%');
  const image = frame.locator('img');
  const initialLeft = await image.evaluate(element => element.style.left);
  await page.mouse.move(frameBox.x + frameBox.width / 2, frameBox.y + frameBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(frameBox.x + frameBox.width / 2 + 35, frameBox.y + frameBox.height / 2, { steps: 4 });
  await page.mouse.up();
  const draggedLeft = await image.evaluate(element => element.style.left);
  expect(draggedLeft).not.toBe(initialLeft);
  await next.click();
  await expect(dialog).toContainText('2 / 6');
  await expect(zoom).toHaveText('100%');
  await slider.press('ArrowRight');
  const secondZoom = await zoom.innerText();
  expect(Number.parseInt(secondZoom, 10)).toBeGreaterThan(100);

  await previous.click();
  await expect(zoom).toHaveText('500%');
  await expect.poll(() => image.evaluate(element => element.style.left)).toBe(draggedLeft);
  await page.keyboard.press('ArrowRight');
  await expect(dialog).toContainText('2 / 6');
  await expect(zoom).toHaveText(secondZoom);
  await dialog.getByTestId('framing-apply').click();
  await expect(dialog).toHaveCount(0);

  await open.first().click();
  await expect(page.getByRole('dialog', { name: '調整構圖' }).getByTestId('framing-zoom-value')).toHaveText('500%');
  await page.getByRole('button', { name: '下一個素材' }).click();
  await expect(page.getByTestId('framing-zoom-value')).toHaveText(secondZoom);

  await page.getByRole('button', { name: '關閉' }).click();
  await open.first().click();
  await page.getByTestId('framing-zoom-value').locator('xpath=../input').press('Home');
  await page.getByRole('button', { name: '下一個素材' }).click();
  await page.getByTestId('framing-zoom-value').locator('xpath=../input').press('Home');
  await page.getByRole('button', { name: '關閉' }).click();

  await open.first().click();
  await expect(page.getByTestId('framing-zoom-value')).toHaveText('500%');
  await page.getByRole('button', { name: '下一個素材' }).click();
  await expect(page.getByTestId('framing-zoom-value')).toHaveText(secondZoom);
});
