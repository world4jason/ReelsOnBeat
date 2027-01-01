import { runExport } from './export-lease.mjs';
export async function startExport(page, quality = '1080', fileName) {
  const editorQuality = page.getByRole('combobox', { name: '匯出畫質', exact: true });
  if (await editorQuality.isVisible()) await editorQuality.selectOption(String(quality));
  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  const settings = page.getByRole('dialog', { name: '匯出設定', exact: true });
  await settings.waitFor({ state: 'visible' });
  await settings.getByRole('combobox', { name: '匯出解析度', exact: true }).selectOption(String(quality));
  if (fileName !== undefined) await settings.getByRole('textbox', { name: '檔案名稱', exact: true }).fill(fileName);
  await runExport(page, () => settings.getByRole('button', { name: '開始匯出', exact: true }).click());
}
