import { expect, type Locator, test } from '@playwright/test';

async function expectInVisualViewport(locator: Locator) {
  await expect.poll(() => locator.evaluate(element => {
    const rect = element.getBoundingClientRect();
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    const right = left + (viewport?.width ?? window.innerWidth);
    const bottom = top + (viewport?.height ?? window.innerHeight);
    return rect.left >= left - 1 && rect.top >= top - 1 && rect.right <= right + 1 && rect.bottom <= bottom + 1;
  })).toBe(true);
}

test('mobile text and export sheets stay in the visible viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/zh-tw');
  await page.locator('[data-testid="template-card"][data-id="cinema-memories"] button').first().click();
  const sample = page.getByRole('button', { name: '用範例照片試玩' });
  await expect(sample).toBeEnabled({ timeout: 15_000 });
  await sample.click();
  await expect(page.getByTestId('preview-canvas')).toBeVisible({ timeout: 15_000 });

  for (const viewport of [
    { width: 320, height: 568 },
    { width: 375, height: 667 },
    { width: 390, height: 844 },
    { width: 667, height: 375 },
  ]) {
    await page.setViewportSize(viewport);

    await page.getByRole('button', { name: '文字', exact: true }).tap();
    const textSheet = page.getByRole('dialog');
    await expect(textSheet).toBeVisible();
    await page.waitForTimeout(350);
    await expectInVisualViewport(textSheet);
    await expectInVisualViewport(textSheet.getByRole('button', { name: '完成', exact: true }));
    await expectInVisualViewport(textSheet.getByRole('textbox').last());
    // Opening the panel by touch must not raise the keyboard during its entrance.
    const title = textSheet.getByRole('textbox').first();
    await expect(title).not.toBeFocused();
    await title.tap();
    await expect(title).toBeFocused();
    await textSheet.getByRole('button', { name: '完成', exact: true }).tap();
    await expect(textSheet).toHaveCount(0);

    await page.getByRole('button', { name: '製作影片', exact: true }).click();
    const exportSheet = page.getByRole('dialog', { name: '匯出設定', exact: true });
    await expect(exportSheet).toBeVisible();
    await page.waitForTimeout(350);
    await expectInVisualViewport(exportSheet);
    await expectInVisualViewport(exportSheet.getByRole('button', { name: '開始匯出', exact: true }));
    await expectInVisualViewport(exportSheet.getByRole('textbox', { name: '檔案名稱' }));
    await exportSheet.getByRole('button', { name: '取消', exact: true }).click();
    await expect(exportSheet).toHaveCount(0);
  }
});

test('mobile editor sheets follow zoom and horizontal panning', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'Page scale and touch pan use Chromium CDP');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto('/zh-tw');
  await page.locator('[data-testid="template-card"][data-id="photo-dump"] button').first().tap();
  await page.getByRole('button', { name: '用範例照片試玩' }).tap();
  const cdp = await page.context().newCDPSession(page);
  const zoom = (pageScaleFactor: number) => cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor });

  for (const [entry, close, action] of [['文字', '完成', '完成'], ['製作影片', '取消', '開始匯出']]) {
    await page.getByRole('button', { name: entry, exact: true }).tap();
    const sheet = page.getByRole('dialog');
    await expect(sheet).toBeVisible();
    await zoom(5);
    await expect.poll(() => page.evaluate(() => window.visualViewport?.width ?? innerWidth)).toBeLessThan(170);
    await expectInVisualViewport(sheet);
    await expectInVisualViewport(sheet.getByRole('button', { name: action, exact: true }));
    const button = sheet.getByRole('button', { name: close, exact: true });
    await expectInVisualViewport(button);
    const field = sheet.getByRole('textbox').first();
    await field.evaluate(element => element.scrollIntoView({ block: 'center' }));
    await expect.poll(() => field.evaluate(element => {
      const rect = element.getBoundingClientRect();
      return document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2) === element;
    })).toBe(true);
    await sheet.evaluate(element => element.scrollTo(0, 0));
    await zoom(2);
    if (entry === '文字') {
      // Pan from the exposed backdrop above the sheet.
      await cdp.send('Input.synthesizeScrollGesture', {
        x: 100, y: 5, xDistance: -240, yDistance: 0, gestureSourceType: 'touch', speed: 900,
      });
      await expect.poll(() => page.evaluate(() => window.visualViewport?.offsetLeft ?? 0)).toBeGreaterThan(0);
      await expectInVisualViewport(sheet);
    }
    await zoom(1);
    await button.tap();
    await expect(sheet).toHaveCount(0);
  }
});
