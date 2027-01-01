import { expect, test } from '@playwright/test';
import { makeMany } from './fixtures/photos';

test('duration labels round to mm:ss and minimum counts use one compact style', async ({ page }) => {
  await page.goto('/zh-tw');
  const card = page.locator('[data-testid="template-card"][data-id="photo-dump"]');
  await expect(card).toContainText('01:03');
  const roundedCard = page.locator('[data-testid="template-card"][data-id="year-dump"]');
  await expect(roundedCard).toContainText('01:04');
  await expect(card.getByTestId('template-min-badge')).toHaveText('至少 6 個');
  const fixedCard = page.locator('[data-testid="template-card"][data-id="year-in-motion"]');
  await expect(fixedCard.getByTestId('template-min-badge')).toHaveText('固定 35 個');
  await expect(card.getByTestId('template-min-badge')).not.toContainText('+');

  await card.getByRole('button').first().click();
  const story = page.getByRole('dialog');
  await expect(story.getByTestId('story-template-range')).toContainText('至少 6 個素材');
  await expect(story.getByText('參考片長 01:03')).toBeVisible();
  const similar = story.getByTestId('story-similar-strip');
  await expect(similar).toContainText('至少 61 個');
  await expect(similar).not.toContainText(/\d+\+/);

  await story.getByRole('button', { name: '用範例照片試玩' }).click();
  await expect(page.getByTestId('preview-canvas')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('cut-length')).toContainText('01:03');
  await expect(page.getByTestId('cut-length')).not.toContainText(/63\.0/);

  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  const exportSheet = page.getByRole('dialog', { name: '匯出設定', exact: true });
  await expect(exportSheet.locator('[data-testid="media-range-summary"]')).toContainText('01:03');
  await expect(exportSheet.locator('[data-testid="media-range-summary"]')).not.toContainText(/63\.00/);
});

test('a 15 item Shibuya edit rounds 31.67 seconds to 00:32', async ({ page }) => {
  await page.goto('/zh-tw');
  const card = page.locator('[data-testid="template-card"][data-id="shibuya-night"]');
  await card.getByRole('button').first().click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /選取照片或影片|模板選素材/ }).click();
  await (await chooser).setFiles(await makeMany(page, 15));
  await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
  await expect(page.getByTestId('cut-length')).toContainText('00:32');
  await expect(page.getByTestId('cut-length')).not.toContainText('31.67');
});

test('fixed-count sibling templates keep an exact count label', async ({ page }) => {
  await page.goto('/zh-tw');
  await page.locator('[data-testid="template-card"][data-id="credits"] button').first().click();
  const similar = page.getByRole('dialog').getByTestId('story-similar-strip');
  await expect(similar).toContainText('固定 42 個');
  await expect(similar).not.toContainText('至少 42 個');
});
