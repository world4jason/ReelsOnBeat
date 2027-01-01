import { test, expect } from '@playwright/test';
import { makeMany, pickPhotos } from './fixtures/photos';

test('switching mobile panels keeps the preview, tabs and export button in place', async ({ page }) => {
  await page.goto('/zh-tw');
  await page.locator('[data-testid="template-card"][data-id="travel-record"]').getByRole('button').first().click();
  await pickPhotos(page, await makeMany(page, 17), /用旅途紀錄模板選(?:素材|照片)/);
  await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
  const tab = page.getByRole('button', { name: '模板與配樂', exact: true });
  const canvas = page.getByTestId('preview-canvas');
  const make = page.getByRole('button', { name: '製作影片', exact: true });
  const geometry = () => Promise.all([canvas, tab, make].map(control => control.boundingBox()));
  for (const [width, height] of [[375, 667], [390, 844], [676, 934], [844, 390]] as const) {
    await page.setViewportSize({ width, height });
    await expect(canvas).toBeInViewport();
    const before = await geometry();
    expect(before[0]!.height).toBeGreaterThan(200);
    await tab.tap();
    await expect(tab).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('button[data-template-id="travel-record"]')).toBeVisible();
    expect(await geometry()).toEqual(before);
    await page.getByRole('button', { name: '素材網格', exact: true }).tap();
    expect(await geometry()).toEqual(before);
  }
});

for (const desktop of [false, true]) {
  test(`${desktop ? 'desktop' : 'mobile'} template search combines with home favorites`, async ({ page }) => {
    if (desktop) await page.setViewportSize({ width: 1365, height: 900 });
    await page.goto('/zh-tw');
    await page.locator('[data-testid="template-card"][data-id="travel-record"]').getByRole('button').first().click();
    const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });
    await page.getByTestId('story-star-button').click();
    const files = await makeMany(page, 17);
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('dialog').getByRole('button', { name: /選取照片或影片|用旅途紀錄模板選(?:素材|照片)/ }).click();
    await (await chooser).setFiles(files);
    await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
    const position = page.getByRole('slider', { name: '預覽定位' });
    await position.press('Home');
    await expect(position).toHaveValue('0');
    if (!desktop) await button('模板與配樂').tap();
    const items = page.locator('button[data-template-id]');
    await button(/^收藏/).click();
    await expect(items).toHaveCount(1);
    await expect(items).toHaveAttribute('data-template-id', 'travel-record');
    if (!desktop) await button('搜尋模板').tap();
    const search = page.getByRole('textbox', { name: '搜尋模板' });
    await search.fill('愛情底片');
    await expect(items).toHaveCount(0);
    await page.getByRole('button', { name: '清除搜尋', exact: true }).click();
    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(items).toHaveCount(1);
    await expect(items).toHaveAttribute('data-template-id', 'travel-record');
    await search.fill('旅途');
    await expect(items).toHaveCount(1);
    if (!desktop) await button('關閉模板搜尋').tap();
    await button('全部').click();
    if (desktop) await search.fill('愛情底片');
    await page.locator('button[data-template-id="love-film"]').click();
    await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'love-film');
    if (!desktop) await button('素材網格').tap();
    await expect.poll(async () => Number(await position.inputValue())).toBeGreaterThan(0);
  });
}

test('the original viewer opens from project media and Escape returns to that list', async ({ page }) => {
  await page.goto('/zh-tw');
  await pickPhotos(page, await makeMany(page, 12));
  await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
  await expect(page.getByRole('button', { name: /原始像素檢視/ })).toHaveCount(0);
  await page.getByRole('button', { name: '素材', exact: true }).click();
  const sheet = page.getByRole('dialog', { name: '素材', exact: true });
  await sheet.getByRole('button', { name: /^查看素材/ }).first().click();
  const viewer = page.getByRole('dialog', { name: '素材檢視', exact: true });
  await expect(viewer).toBeVisible();
  await expect(viewer.getByRole('button', { name: '適應視窗' })).toHaveAttribute('aria-pressed', 'true');
  await viewer.getByRole('button', { name: '原始尺寸' }).click();
  await viewer.getByRole('button', { name: '下一個素材' }).click();
  await expect(viewer).toContainText('2 / 12');
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(sheet).toBeVisible();
});
