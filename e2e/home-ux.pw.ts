import { expect, test } from '@playwright/test';

test('home explains the three steps, offers search, and keeps empty favorites clear', async ({ page }) => {
  await page.route('**/samples/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/zh-tw');

  const firstSkeleton = page.getByTestId('template-card-skeleton').first();
  await expect(firstSkeleton).toBeAttached();
  await expect.poll(() => firstSkeleton.evaluate((node) => getComputedStyle(node).opacity)).toBe('1');
  await expect(page.getByRole('heading', { level: 1, name: '選一個模板，把照片變成影片' })).toBeVisible();
  await expect(page.getByTestId('home-workflow')).toContainText('選照片或影片');
  await expect(page.getByTestId('home-workflow')).toContainText('選模板');
  await expect(page.getByTestId('home-workflow')).toContainText('調整順序');
  await expect(page.getByTestId('home-primary-cta')).toBeEnabled();

  const search = page.getByRole('searchbox', { name: '搜尋首頁模板' });
  await search.fill('帶我去月球');
  await expect(page.getByTestId('filtered-results')).toBeVisible();
  await expect(page.locator('[data-testid="template-card"][data-id="to-the-moon"]')).toBeVisible();
  await expect(page.getByTestId('template-card')).toHaveCount(1);
  await page.getByTestId('home-search-clear').click();
  await expect(page.getByTestId('template-shelf')).toHaveCount(7);

  const movieCard = page.locator('[data-shelf="featured"] [data-testid="template-card"][data-id="cinema-memories"]');
  await movieCard.scrollIntoViewIfNeeded();
  await expect(movieCard.locator('img')).toBeAttached();
  await expect(movieCard.locator('canvas')).not.toHaveAttribute('data-live', '');

  await page.getByTestId('category-pill-starred').click();
  const emptyState = page.getByTestId('template-empty-state');
  await expect(emptyState).toContainText('還沒有收藏任何模板');
  await expect(emptyState).not.toContainText('放寬素材數量、方向或音樂氛圍');
});

test('the guide matches the homepage steps and names the mobile and desktop pick controls', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/zh-tw');

  await expect(page.getByTestId('header-guide-btn')).toContainText('教學');
  await page.getByTestId('header-guide-btn').click();
  const guide = page.getByRole('region', { name: '怎麼玩 ReelsOnBeat' });
  await expect(guide).toContainText('選照片或影片');
  await expect(guide).toContainText('選一個模板');
  await expect(guide).toContainText('調整素材順序');
  const screenshots = guide.getByTestId('guide-step-screenshot');
  await expect(screenshots).toHaveCount(3);
  for (const screenshot of await screenshots.all()) {
    await expect(screenshot).toBeVisible();
    expect(await screenshot.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
  }
  await expect(guide.locator('[data-testid="guide-step-mobile"]')).toBeVisible();
  await expect(guide.getByRole('button', { name: '查看素材' })).toBeVisible();

  await page.setViewportSize({ width: 1440, height: 960 });
  await expect(guide.locator('[data-testid="guide-step-desktop"]')).toBeVisible();
});

test('the home page has a back-to-top control after scrolling through template rows', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto('/zh-tw');
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.getByTestId('home-back-to-top')).toBeVisible();
  await page.getByTestId('home-back-to-top').click();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(40);
});

test('the compact trust line and guide control do not overlap on narrow screens', async ({ page }) => {
  await page.goto('/zh-tw');
  for (const width of [320, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    const headerStart = await page.locator('[class*="headerStart"]').boundingBox();
    const headerEnd = await page.locator('[class*="headerEnd"]').boundingBox();
    expect(headerStart, `header start at ${width}px`).not.toBeNull();
    expect(headerEnd, `header actions at ${width}px`).not.toBeNull();
    expect(headerStart!.x + headerStart!.width, `header columns at ${width}px`).toBeLessThanOrEqual(headerEnd!.x + 1);
    await expect(page.getByTestId('header-guide-btn')).toBeVisible();
  }
});
