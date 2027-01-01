import { expect, test } from '@playwright/test';
import { makeMany, pickPhotos } from './fixtures/photos';

for (const desktop of [false, true]) {
  test.describe(desktop ? 'desktop' : 'mobile', () => {
    if (desktop) test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });

    test('preview shows minutes and seconds and tracks the selected export resolution', async ({ page }) => {
      await page.goto('/zh-tw');
      await pickPhotos(page, await makeMany(page, 12));
      await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
      const seek = page.getByRole('slider', { name: '預覽定位' });
      const bar = seek.locator('..');
      await expect(bar).toHaveText(/^\d{2}:\d{2}\/\d{2}:\d{2}$/);
      await seek.press('Home');
      await expect(bar).toHaveText(/^00:00\/\d{2}:\d{2}$/);
      await seek.press('End');
      const lastFrame = Number(await seek.getAttribute('max'));
      const mmss = (frame: number) => [Math.floor(frame / 1800), Math.floor(frame / 30) % 60]
        .map(value => String(value).padStart(2, '0')).join(':');
      await expect(bar).toHaveText(mmss(lastFrame) + '/' + mmss(lastFrame + 1));
      await page.getByRole('button', { name: '時間軸', exact: true }).click();
      const ruler = page.getByTestId('rendered-timeline').locator('..').locator('[aria-hidden="true"]').first();
      await expect(ruler.locator('span')).toHaveText(Array(9).fill(/^\d{2}:\d{2}$/));

      const hint = page.getByTestId('export-preview-warning');
      await expect(hint).toBeHidden();
      await page.getByRole('button', { name: '製作影片', exact: true }).click();
      const picker = page.getByRole('dialog').getByRole('combobox', { name: '匯出解析度', exact: true });
      await expect(hint).toContainText('4K');
      for (const [quality, label] of [['1080', '1080p'], ['720', '720p'], ['2160', '4K']] as const) {
        await picker.selectOption(quality);
        await expect(picker).toHaveValue(quality);
        await expect(hint).toContainText(label);
      }
      await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click();
      await expect(hint).toBeHidden();
    });
  });
}
