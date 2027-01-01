import { expect, test } from '@playwright/test';
import { makeMany, pickPhotos } from './fixtures/photos';
import { openMobileEditor } from './helpers/export';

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

test('the export tip never covers the button that starts the video', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openMobileEditor(page);
  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  const settings = page.getByRole('dialog', { name: '匯出設定', exact: true });
  const tip = page.getByTestId('onboarding-tip');
  await expect(tip).toHaveAttribute('data-tip', 'export');
  await expect(tip.getByRole('button', { name: '知道了' })).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('onboarding-spotlight')).toHaveCount(0);
  // A trial click checks that nothing else would receive the tap, without making a video.
  await settings.getByRole('button', { name: '開始匯出', exact: true }).click({ trial: true });
  await settings.getByRole('button', { name: '取消', exact: true }).click({ trial: true });
  await page.screenshot({ path: testInfo.outputPath('export-tip.png') });
  await tip.getByRole('button', { name: '知道了' }).click();
  await expect(tip).toBeHidden();
  await expect(settings).toBeVisible();
});

for (const [name, width, height] of [['a small phone', 320, 568], ['a phone', 390, 664], ['a phone on its side', 844, 390], ['a computer', 1280, 800]] as const) {
  test(`the editor tip leaves the editing controls free on ${name}`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await page.addInitScript(() => {
      for (const id of ['home', 'media']) localStorage.setItem(`reelsonbeat.onboarding.${id}.v1`, '1');
    });
    await page.goto('/zh-tw');
    await page.locator('[data-testid="template-card"][data-id="shibuya-night"]').getByRole('button').first().click();
    const photos = await makeMany(page, 15);
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('dialog', { name: '澀谷之夜', exact: true }).getByTestId('story-pick-btn').click();
    await (await chooser).setFiles(photos);
    const tip = page.getByTestId('onboarding-tip');
    await expect(tip).toHaveAttribute('data-tip', 'editor');
    await expect(tip).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('editor-tip.png'), scale: 'css' });
    // Trial clicks check that nothing else would receive the tap.
    const dock = page.getByTestId('editor-media-dock');
    await dock.getByRole('button', { name: '批次替換' }).click({ trial: true });
    await dock.locator('article[data-photo-index="0"]').getByRole('button').first().click({ trial: true });
    await page.getByRole('button', { name: '回上一頁' }).click({ trial: true });
    await page.getByRole('button', { name: '製作影片', exact: true }).click({ trial: true });
    if (width > 950) {
      await page.locator('[role="group"][aria-label="模板"] button[data-template-id]').first().click({ trial: true });
    } else {
      // Opening the templates hides the items the tip is about, so it steps aside.
      await page.getByRole('button', { name: '模板與配樂', exact: true }).click();
      await expect(tip).toBeHidden();
      await page.getByRole('button', { name: '素材網格', exact: true }).click();
    }
    await tip.getByRole('button', { name: '知道了' }).click();
    await expect(tip).toBeHidden();
  });
}
