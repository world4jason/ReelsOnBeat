import { expect, test } from '@playwright/test';
import { INSTAGRAM_URL, ISSUES_URL } from '../src/config/brand';
import { makeMany, pickPhotos } from './fixtures/photos';
import { colourClip } from './helpers/mp4';

test('help and local feedback are reachable on a small phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/zh-tw');
  // Mobile bottom navigation bar keeps Home, Media, centered + create action, AI and Drafts within reach; Guide (?) sits in header.
  for (const label of ['首頁', '素材', 'AI', '草稿夾']) {
    await expect(page.getByRole('tab', { name: label })).toBeInViewport({ ratio: 1 });
  }
  await expect(page.getByTestId('header-guide-btn')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: '選取照片或影片' })).toBeInViewport({ ratio: 1 });
  const helpLink = page.getByRole('link', { name: '使用說明' });
  await expect(helpLink).toHaveAttribute('href', '/zh-tw/help');
  await helpLink.click();
  const guide = page.locator('article');
  await expect(guide).toContainText('最少 6 個');
  await expect(guide).toContainText('5–10 秒');
  expect(await page.evaluate(() => document.body.scrollHeight / innerHeight)).toBeLessThanOrEqual(1.5);
  await page.getByRole('link', { name: /請 AI 幫你做/ }).click();
  await expect(page.getByRole('link', { name: '查看 AI 會讀的完整指南' })).toHaveAttribute('href', '/agent.md');
  await page.getByRole('tab', { name: '首頁' }).click();
  await page.getByRole('link', { name: '回報問題' }).click();
  await expect(page.getByRole('textbox')).toHaveValue(/裝置型號[\s\S]+重現步驟[\s\S]+草稿/);
  await page.getByRole('button', { name: '複製回報範本' }).click();
  await expect(page.getByRole('status')).toContainText(/已複製|手動複製/);
  await expect(page.getByRole('link', { name: 'Instagram @world4jason' })).toHaveAttribute('href', INSTAGRAM_URL);
  await expect(page.getByRole('link', { name: 'GitHub', exact: true })).toHaveAttribute('href', ISSUES_URL);
});

test('agent table, gallery and editor use the same photo limits', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  const guide = await page.request.get('/llms.txt');
  expect(guide.headers()['content-type']).toContain('text/plain');
  const rows = [...(await guide.text()).matchAll(/^\| [^|]+ \| ([\w-]+) \| (?:固定 )?(\d+)(?:–(\d+))? \|$/gm)];
  await page.goto('/zh-tw');
  await expect(page.getByTestId('template-card')).toHaveCount(rows.length);
  for (const [, id, min, max] of rows) {
    const card = page.locator('[data-testid="template-card"][data-id="' + id + '"]');
    const range = await card.getByTestId('template-media-range').textContent();
    const counts = range?.match(/\d+/g);
    expect(counts, id).toEqual(max ? [min, max] : counts?.length === 2 ? [min, min] : [min]);
  }
  await pickPhotos(page, await makeMany(page, 30), '選取照片或影片');
  for (const id of ['nest', 'love-film', 'rollover', 'to-the-moon']) {
    const row = rows.find(r => r[1] === id)!;
    expect(row, id + ' must be listed in the public guide').toBeDefined();
    await page.locator('[data-template-id="' + id + '"]').click();
    await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', id);
    await expect(page.getByTestId('cut-length')).toContainText('最多 ' + row[3] + ' 張');
  }
});

test('love-film shows clip cuts and holds without blocking export', async ({ page }) => {
  await page.goto('/zh-tw');
  const long = await colourClip(page, 30, 45);
  const short = { ...await colourClip(page, 30, 3), name: 'short.mp4' };
  const photos = await makeMany(page, 6);
  await page.locator('[data-testid="template-card"][data-id="love-film"] button').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('5–10 秒');
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: /選取照片或影片|模板選素材/ }).click();
  await (await chooser).setFiles([long, short, ...photos]);
  await expect(page.locator('[data-photo-index="0"]')).toContainText('按原速裁切至 7.9 秒');
  await expect(page.locator('[data-photo-index="1"]')).toContainText('最後一幀定格補滿');
  await expect(page.getByRole('button', { name: '製作影片', exact: true })).toBeEnabled();
});
