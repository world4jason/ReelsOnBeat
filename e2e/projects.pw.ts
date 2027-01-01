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
  await expect(prompt).toHaveValue(/保留模板原配樂與音效.*不得替換.*不要下載、擷取、重製/);
  const length = (await prompt.inputValue()).length;
  const selection = () => prompt.evaluate((el: HTMLTextAreaElement) => [el.selectionStart, el.selectionEnd]);
  await expect.poll(selection).toEqual([0, length]);
  await prompt.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(0, 0));
  await copy.click();
  await expect.poll(selection).toEqual([0, length]);
  await page.getByRole('tab', { name: /草稿夾/ }).click();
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

for (const [path, label, rule, fallback] of [
  ['zh-tw', '複製提示詞', '不得替換、靜音、另加或自行合成音樂與音效', '原始素材包與設定清單'],
  ['zh-cn', '复制提示词', '不得替换、静音、另加或自行合成音乐与音效', '原始素材包与设置清单'],
  ['en', 'Copy prompt', 'Never replace, mute, add or synthesize music or effects', 'original media package and settings'],
  ['ja', 'プロンプトをコピー', '差し替え、消音、追加、合成は禁止', '元の素材一式と設定'],
] as const) {
  test(`copied prompt keeps original audio and provides a handoff in ${path}`, async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (text: string) => { document.documentElement.dataset.copied = text; } },
    }));
    await page.goto('/' + path);
    await page.getByRole('tab', { name: 'AI' }).click();
    await button(page, label).click();
    const copied = page.locator('html');
    await expect(copied).toHaveAttribute('data-copied', new RegExp(rule));
    await expect(copied).toHaveAttribute('data-copied', new RegExp(fallback));
  });
}
