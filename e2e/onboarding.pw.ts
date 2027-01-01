import { expect, test } from '@playwright/test';
import { makeMany, pickPhotos } from './fixtures/photos';

test('skip persists and the guide can restart onboarding', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/zh-tw');
  const tip = page.getByTestId('onboarding-tip');
  await expect(tip).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('in-app-browser-dialog')).toBeHidden();
  await tip.getByRole('button', { name: '略過教學' }).click();
  await page.reload();
  await expect(page.getByTestId('template-card').first().getByRole('button').first()).toBeEnabled();
  await expect(tip).toBeHidden();
  await page.getByTestId('header-guide-btn').click();
  await expect(tip).toBeHidden();
  await page.getByTestId('onboarding-replay').click();
  await expect(tip).toBeInViewport({ ratio: 1 });
});

test('first visit follows template selection through export settings', async ({ page }) => {
  await page.goto('/zh-tw');
  const tip = page.getByTestId('onboarding-tip');
  const acknowledge = tip.getByRole('button', { name: '知道了' });
  await expect(tip).toContainText('模板');
  await acknowledge.click();
  await page.reload();
  await page.locator('[data-testid="template-card"][data-id="shibuya-night"]').getByRole('button').first().click();
  await expect(tip).toContainText('照片');
  await acknowledge.click();
  await pickPhotos(page, await makeMany(page, 15), /用澀谷之夜模板選(?:素材|照片)/);
  await expect(tip).toContainText('順序');
  await acknowledge.click();
  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  await expect(tip).toContainText('開啟');
  await acknowledge.click();
  await expect(tip).toBeHidden();
});
