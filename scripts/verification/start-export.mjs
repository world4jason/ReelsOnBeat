export async function startExport(page, quality = '1080') {
  const viewport = page.viewportSize();
  if (!viewport || viewport.width > 950) {
    const editorQuality = page.getByRole('combobox', { name: '匯出畫質', exact: true });
    if (await editorQuality.isVisible()) await editorQuality.selectOption(String(quality));
    await page.getByRole('button', { name: '製作影片', exact: true }).click();
    return;
  }
  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  const settings = page.getByRole('dialog', { name: '匯出設定', exact: true });
  await settings.waitFor({ state: 'visible' });
  await settings.getByRole('combobox', { name: '匯出解析度', exact: true }).selectOption(String(quality));
  await settings.getByRole('button', { name: '開始匯出', exact: true }).click();
}
