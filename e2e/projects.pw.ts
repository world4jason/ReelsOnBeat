import { expect, type Page, test } from '@playwright/test';
import { AGENT_GUIDE_URL } from '../src/config/brand';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('the shared prompt is selected for manual copying when clipboard access is unavailable', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
  await page.goto('/zh-tw');
  await page.getByRole('tab', { name: 'AI' }).click();
  const copy = button(page, '複製提示詞');
  await expect(copy).toHaveCount(1);
  await expect(page.locator('input[accept*=zip]')).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('ZIP');
  await expect(page.getByRole('button', { name: /ChatGPT|Claude|Gemini|Codex|Grok Bot|Muse|其他 AI 助理/ })).toHaveCount(0);
  await copy.click();
  const prompt = page.getByRole('textbox');
  await expect(prompt).toHaveValue(/只使用我附上的照片和影片.*確認.*MP4/);
  await expect(prompt).toHaveValue(new RegExp(AGENT_GUIDE_URL));
  await expect(prompt).not.toHaveValue(/ZIP/i);
  const length = (await prompt.inputValue()).length;
  const selection = () => prompt.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd]);
  await expect.poll(selection).toEqual([0, length]);
  await prompt.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 0));
  await copy.click();
  await expect.poll(selection).toEqual([0, length]);
  await page.getByRole('tab', { name: /我的/ }).click();
  await page.getByTestId('vault-tab-drafts').click();
  await expect(page.locator('main')).not.toContainText('ZIP');
  await page.getByRole('link', { name: 'ReelsOnBeat home' }).click();
  await expect(button(page, '選取照片或影片')).toBeVisible();
});

test('one button copies the shared prompt and confirms success', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: async (text: string) => { document.documentElement.dataset.copied = text; } },
  }));
  await page.goto('/zh-tw');
  await page.getByRole('tab', { name: 'AI' }).click();
  await button(page, '複製提示詞').click();
  await expect(button(page, '已複製')).toBeVisible();
  await expect(page.getByRole('textbox')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-copied', /只使用我附上的照片和影片.*確認.*MP4/);
  await expect(page.locator('html')).toHaveAttribute('data-copied', new RegExp(AGENT_GUIDE_URL));
});
