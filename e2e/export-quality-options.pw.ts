import { expect, test, type Page } from '@playwright/test';
import { makeMany } from './fixtures/photos';

test.use({ viewport: { width: 1440, height: 900 }, isMobile: false });

async function openEditor(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/zh-tw');
  await page.locator('[data-testid="template-card"][data-id="love-film"]').getByRole('button').first().click();
  const files = await makeMany(page, 8);
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: '選取照片或影片', exact: true }).click();
  await (await chooser).setFiles(files);
  await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
}

async function expectQualityChoices(picker: ReturnType<Page['getByRole']>) {
  await expect(picker).toBeEnabled();
  const options = picker.locator('option');
  await expect(options).toHaveCount(3);
  const details = await options.evaluateAll(nodes => nodes.map(option => ({
    disabled: (option as HTMLOptionElement).disabled,
    label: option.textContent?.trim() ?? '',
  })));
  expect(details.every(option => !option.disabled)).toBe(true);
  expect(details.map(option => option.label)).toEqual([
    expect.stringMatching(/^720p .*\d+(?:\.\d+)?–\d+(?:\.\d+)? MB$/),
    expect.stringMatching(/^1080p .*\d+(?:\.\d+)?–\d+(?:\.\d+)? MB$/),
    expect.stringMatching(/^4K .*\d+(?:\.\d+)?–\d+(?:\.\d+)? MB$/),
  ]);
}

test('export quality menus explain each estimated size and keep the choices available', async ({ page }) => {
  await openEditor(page);

  const editorPicker = page.getByRole('combobox', { name: '匯出畫質', exact: true });
  await expectQualityChoices(editorPicker);
  await editorPicker.selectOption('720');
  await expect(editorPicker).toHaveValue('720');
  await editorPicker.selectOption('2160');
  await expect(editorPicker).toHaveValue('2160');

  for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 667 }]) {
    await page.setViewportSize(viewport);
    const make = page.getByRole('button', { name: '製作影片', exact: true });
    await expect(make).toBeVisible();
    const [qualityBox, makeBox] = await Promise.all([editorPicker.boundingBox(), make.boundingBox()]);
    expect(qualityBox).not.toBeNull();
    expect(makeBox).not.toBeNull();
    expect(qualityBox!.x + qualityBox!.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(makeBox!.x + makeBox!.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(qualityBox!.x).toBeGreaterThanOrEqual(-1);
    expect(makeBox!.x).toBeGreaterThanOrEqual(-1);
    expect(qualityBox!.x + qualityBox!.width <= makeBox!.x || makeBox!.x + makeBox!.width <= qualityBox!.x
      || qualityBox!.y + qualityBox!.height <= makeBox!.y || makeBox!.y + makeBox!.height <= qualityBox!.y).toBe(true);
  }

  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '匯出設定', exact: true });
  const dialogPicker = dialog.getByRole('combobox', { name: '匯出解析度', exact: true });
  await expectQualityChoices(dialogPicker);
  for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 667 }]) {
    await page.setViewportSize(viewport);
    const start = dialog.getByRole('button', { name: '開始匯出', exact: true });
    await expect(start).toBeVisible();
    const [pickerBox, startBox] = await Promise.all([dialogPicker.boundingBox(), start.boundingBox()]);
    expect(pickerBox).not.toBeNull();
    expect(startBox).not.toBeNull();
    expect(pickerBox!.x).toBeGreaterThanOrEqual(-1);
    expect(pickerBox!.x + pickerBox!.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(startBox!.x).toBeGreaterThanOrEqual(-1);
    expect(startBox!.x + startBox!.width).toBeLessThanOrEqual(viewport.width + 1);
  }
  await dialogPicker.selectOption('1080');
  await expect(dialogPicker).toHaveValue('1080');
  await dialog.getByRole('button', { name: '取消', exact: true }).click();
});
