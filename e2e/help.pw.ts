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
  await expect(guide).toContainText('最少 7 個');
  await expect(guide).toContainText('5–10 秒');
  expect(await page.evaluate(() => document.body.scrollHeight / innerHeight)).toBeLessThanOrEqual(1.5);
  await page.getByRole('link', { name: /請 AI 幫你做/ }).click();
  await expect(page.getByRole('link', { name: '看 ReelsOnBeat 的 AI 使用說明' })).toHaveAttribute('href', '/agent.md');
  await expect(page.locator('ol')).toContainText('把你願意分享的照片和影片附到 AI 對話');
  await expect(page.locator('ol li')).toHaveCount(3);
  await expect(page.getByText(/交由該 AI 服務處理/)).toBeVisible();
  await expect(page.getByText(/如果 AI 不能讀取附件或操作瀏覽器/)).toBeVisible();
  await page.getByRole('tab', { name: '首頁' }).click();
  await page.getByRole('link', { name: '回報問題' }).click();
  const report = page.getByRole('textbox');
  await expect(report).toHaveValue(/裝置型號[\s\S]+瀏覽器與作業系統[\s\S]+發生的問題[\s\S]+重現方式/);
  await expect(report).not.toHaveAttribute('readonly');
  await report.fill('瀏覽器與作業系統（自動填入，可刪改）：test browser\n發生的問題：test report');
  await page.getByRole('button', { name: '複製回報範本' }).click();
  await expect(page.getByRole('status')).toContainText(/已複製|手動複製/);
  await expect(page.getByRole('link', { name: 'Instagram @world4jason' })).toHaveAttribute('href', INSTAGRAM_URL);
  await expect(page.getByRole('link', { name: 'GitHub', exact: true })).toHaveAttribute('href', ISSUES_URL);
  await page.goto('/licenses');
  await expect(page.getByRole('heading', { name: '授權與隱私' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '草稿、紀錄與清除' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '使用 AI 時' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '配樂' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '聯絡方式' })).toBeVisible();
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
    const capacityDetails = page.getByTestId('media-range-summary').locator('details');
    await capacityDetails.locator('summary').click();
    await expect(capacityDetails).toContainText('最多 ' + row[3] + ' 張');
  }
});

test('love-film shows clip cuts and holds without blocking export', async ({ page }) => {
  await page.goto('/zh-tw');
  const long = await colourClip(page, 30, 45);
  const short = { ...await colourClip(page, 30, 3), name: 'short.mp4' };
  const photos = await makeMany(page, 16);
  await page.locator('[data-testid="template-card"][data-id="love-film"] button').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('5–10 秒');
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: /選取照片或影片|模板選素材/ }).click();
  await (await chooser).setFiles([long, short, ...photos]);
  await expect(page.locator('[data-photo-index="0"]')).toContainText('按原速裁切至 4.4 秒');
  await expect(page.locator('[data-photo-index="1"]')).toContainText('最後一幀定格補滿');
  await expect(page.getByRole('button', { name: '製作影片', exact: true })).toBeEnabled();
});
