import { expect, test } from '@playwright/test';
import { makeMany, pickPhotos } from './fixtures/photos';
import { waitForDraft } from './helpers/draft';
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

for (const width of [375, 1280]) {
  test('try a template then switch to personal media at width ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 810 });
    await page.goto('/zh-tw');
    const tip = page.getByTestId('onboarding-tip');
    const next = tip.getByRole('button', { name: '知道了' });
    await expect(tip).toContainText('內建照片');
    await expect(tip).toContainText('照片或 3–5 秒短影片');
    await page.screenshot({ path: info.outputPath('trial-first.png'), scale: 'css' });
    await next.click();
    const card = page.locator('[data-testid="template-card"][data-id="vlog-one"]').first();
    await card.getByRole('button').first().click();
    await expect(tip).toContainText('用範例照片試玩');
    await next.click();
    const trial = page.getByTestId('story-sample-btn');
    await expect(trial).toHaveCSS('background-color', 'rgb(255, 255, 255)');
    await page.screenshot({ path: info.outputPath('trial-story.png') });
    await trial.click();
    const preview = page.getByTestId('preview-canvas');
    await expect(preview).toHaveAttribute('data-template', 'vlog-one', { timeout: 15000 });
    await expect(tip).toContainText('換成我的素材');
    await expect(tip).toContainText('照片或 3–5 秒短影片');
    await expect(page.getByTestId('editor-media-dock')).toContainText('照片或 3–5 秒短影片');
    await page.screenshot({ path: info.outputPath('trial-edit.png') });
    await next.click();
    const own = page.getByRole('button', { name: '換成我的素材', exact: true });
    await expect(own).toBeInViewport({ ratio: 0.99 });
    const text = page.getByRole('button', { name: '文字', exact: true });
    if (width < 800) await text.click();
    const title = page.getByRole('textbox').first();
    await title.fill('海邊散步');
    await title.blur();
    if (width < 800) await page.getByRole('button', { name: '完成', exact: true }).click();
    await pickPhotos(page, [], '換成我的素材');
    await expect(own).toBeVisible();
    const count = width < 800 ? 8 : 6;
    await pickPhotos(page, await makeMany(page, count), '換成我的素材');
    await expect(own).toBeHidden();
    await expect(preview).toHaveAttribute('data-template', 'vlog-one');
    await expect(page.getByTestId('editor-media-dock').locator('[data-photo-index]')).toHaveCount(count);
    if (width < 800) await text.click();
    await expect(title).toHaveValue('海邊散步');
    await page.screenshot({ path: info.outputPath('trial-own.png') });
    await waitForDraft(page, count);
    await page.reload();
    await expect(preview).toHaveAttribute('data-template', 'vlog-one');
    if (width < 800) await text.click();
    await expect(title).toHaveValue('海邊散步');
  });
}

test('the largest trial uses 111 separate photos without a file picker', async ({ page }) => {
  await page.goto('/zh-tw');
  await page.getByTestId('onboarding-tip').getByRole('button', { name: '略過教學' }).click();
  await page.locator('[data-testid="template-card"][data-id="year-dump"]').first().getByRole('button').first().click();
  await page.getByTestId('story-sample-btn').click();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'year-dump', { timeout: 15000 });
  await expect(page.getByTestId('editor-media-dock').locator('article[data-photo-index]')).toHaveCount(111);
  await page.reload();
  await page.locator('[data-testid="template-card"][data-id="year-dump"]').first().getByRole('button').first().click();
  await expect(page.getByTestId('story-pick-btn')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});

for (const width of [320, 1280]) {
  test('failed trial can retry the same template at width ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 800 });
    let attempts = 0;
    // This photo is only fetched for the largest trial, never for gallery previews.
    await page.route('**/samples/111.webp', route => {
      if (++attempts > 1) return route.continue();
      return width === 320 ? route.fulfill({ status: 503 }) :
        route.fulfill({ contentType: 'image/webp', body: 'broken image' });
    });
    await page.goto('/zh-tw');
    await page.getByTestId('onboarding-tip').getByRole('button', { name: '略過教學' }).click();
    await page.locator('[data-testid="template-card"][data-id="year-dump"]').first().getByRole('button').first().click();
    await page.getByTestId('story-sample-btn').click();
    await expect(page.getByTestId('trial-load-error')).toContainText('範例照片載入失敗', { timeout: 15000 });
    await expect(page.getByTestId('trial-retry-btn')).toBeInViewport();
    expect(await page.evaluate(() => localStorage.getItem('reelsonbeat.trial.choice.v1'))).toBeNull();
    await page.screenshot({ path: info.outputPath('trial-retry.png'), scale: 'css' });
    await page.getByTestId('trial-retry-btn').click();
    await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'year-dump', { timeout: 15000 });
    await expect(page.getByTestId('editor-media-dock').locator('article[data-photo-index]')).toHaveCount(111);
    expect(attempts).toBe(2);
    expect(await page.evaluate(() => localStorage.getItem('reelsonbeat.trial.choice.v1'))).toBe('1');
  });
}

test('an unreadable personal file does not change the first visit preference', async ({ page }) => {
  await page.goto('/zh-tw');
  await page.getByTestId('onboarding-tip').getByRole('button', { name: '略過教學' }).click();
  const card = page.locator('[data-testid="template-card"][data-id="vlog-one"]').first();
  await card.getByRole('button').first().click();
  const picker = page.waitForEvent('filechooser');
  await page.getByTestId('story-pick-btn').click();
  await (await picker).setFiles([{ name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('invalid') }]);
  await expect(page.getByText(/有 1 個素材無法讀取/).first()).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('reelsonbeat.trial.choice.v1'))).toBeNull();
  await page.reload();
  await card.getByRole('button').first().click();
  await expect(page.getByTestId('story-sample-btn')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  const valid = await makeMany(page, 7);
  const nextPicker = page.waitForEvent('filechooser');
  await page.getByTestId('story-pick-btn').click();
  await (await nextPicker).setFiles(valid);
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'vlog-one');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('reelsonbeat.trial.choice.v1'))).toBe('1');
});

test('a failed trial does not offer to retry a different template', async ({ page }) => {
  await page.route('**/samples/111.webp', route => route.fulfill({ status: 503 }));
  await page.goto('/zh-tw');
  await page.getByTestId('onboarding-tip').getByRole('button', { name: '略過教學' }).click();
  await page.locator('[data-testid="template-card"][data-id="year-dump"]').first().getByRole('button').first().click();
  await page.getByTestId('story-sample-btn').click();
  await expect(page.getByTestId('trial-load-error')).toBeVisible({ timeout: 15000 });
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('trial-load-error')).toHaveCount(0);
  await expect(page.getByTestId('story-sample-btn')).toBeEnabled();
});
