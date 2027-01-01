import { expect, type Page, test } from '@playwright/test';
import { cutShort } from './fixtures/errors';
import { makeMany, makePhotos, PHOTOS } from './fixtures/photos';

let pageErrors: Error[];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (error) => {
    if (!cutShort(error)) pageErrors.push(error);
  });
});

test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

async function dragTile(page: Page, fromIndex: number, toIndex: number) {
  const from = page.getByTestId('library-tile').nth(fromIndex).locator('button').first();
  const to = page.getByTestId('library-tile').nth(toIndex).locator('button').first();
  const start = (await from.boundingBox())!;
  const end = (await to.boundingBox())!;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2 - 12, start.y + start.height / 2, { steps: 3 });
  await page.mouse.move(end.x + 8, end.y + end.height / 2, { steps: 12 });
  await page.mouse.up();
  // Let dnd-kit release its 50ms post-drag click-suppression capture listener.
  await page.waitForTimeout(80);
}

test('desktop puts Media, AI and Drafts in the header without a Home tab, plus Guide (?) and a single create action', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/zh-tw');

  const desktopNav = page.getByTestId('desktop-nav');
  await expect(desktopNav).toBeVisible();
  await expect(page.getByTestId('mobile-nav')).toBeHidden();
  await expect(desktopNav.getByRole('tab')).toHaveText(['素材', 'AI', '草稿夾']);
  await expect(desktopNav.getByRole('tab', { name: '首頁' })).toHaveCount(0);
  await expect(page.getByTestId('desktop-create-btn')).toBeVisible();
  await expect(page.getByRole('button', { name: '選取照片或影片' })).toHaveCount(1);

  await page.getByTestId('header-guide-btn').click();
  await expect(page.getByRole('heading', { level: 1, name: '怎麼玩 ReelsOnBeat' })).toBeVisible();

  await desktopNav.getByRole('tab', { name: '素材' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '管理你的素材' })).toBeVisible();

  await desktopNav.getByRole('tab', { name: 'AI' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '用 AI 做短片' })).toBeVisible();

  await desktopNav.getByRole('tab', { name: '草稿夾' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '草稿夾' })).toBeVisible();

  // Clicking the brand logo returns to the home template gallery.
  await page.getByRole('link', { name: 'ReelsOnBeat home' }).click();
  await expect(page.getByTestId('discovery-bar')).toBeVisible();
});

test('mobile shows a 5-slot bottom bar (Home, Media, +, AI, Drafts), Guide (?) in the header, and hides the bar in the editor', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/zh-tw');

  const mobileNav = page.getByTestId('mobile-nav');
  await expect(mobileNav).toBeVisible();
  await expect(page.getByTestId('desktop-nav')).toBeHidden();
  await expect(mobileNav.getByRole('tab')).toHaveText(['首頁', '素材', 'AI', '草稿夾']);
  const createBtn = page.getByTestId('mobile-create-btn');
  await expect(createBtn).toBeVisible();
  await expect(page.getByRole('button', { name: '選取照片或影片' })).toHaveCount(1);
  await expect(page.getByTestId('header-guide-btn')).toBeInViewport({ ratio: 1 });

  // Verify visual left-to-right order: Home < Media < (+) < AI < Drafts.
  const tabBoxes = await mobileNav.getByRole('tab').evaluateAll((nodes) =>
    nodes.map((node) => {
      const rect = node.getBoundingClientRect();
      return { left: rect.left, bottom: rect.bottom };
    }),
  );
  const createBox = (await createBtn.boundingBox())!;
  expect(tabBoxes[0]!.left).toBeLessThan(tabBoxes[1]!.left);
  expect(tabBoxes[1]!.left).toBeLessThan(createBox.x);
  expect(createBox.x).toBeLessThan(tabBoxes[2]!.left);
  expect(tabBoxes[2]!.left).toBeLessThan(tabBoxes[3]!.left);
  expect(tabBoxes[0]!.bottom).toBeLessThanOrEqual(667);

  await page.getByTestId('header-guide-btn').click();
  await expect(page.getByRole('heading', { level: 1, name: '怎麼玩 ReelsOnBeat' })).toBeVisible();

  await mobileNav.getByRole('tab', { name: '草稿夾' }).click();
  await expect(page.getByTestId('drafts-empty')).toBeVisible();

  await mobileNav.getByRole('tab', { name: '首頁' }).click();
  await expect(page.getByTestId('discovery-bar')).toBeVisible();

  // Add media via Media tab and verify the bottom bar hides upon entering the editor.
  await mobileNav.getByRole('tab', { name: '素材' }).click();
  const photos = await makeMany(page, 6);
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('library-add-empty').click();
  await (await chooser).setFiles(photos);
  await expect(page.getByTestId('library-tile')).toHaveCount(6);
  await expect(page.getByTestId('mobile-tab-badge-media')).toHaveText('6');

  await page.getByRole('button', { name: '直接開剪' }).click();
  await expect(page.getByTestId('preview-canvas')).toBeVisible();
  await expect(page.getByTestId('mobile-nav')).toHaveCount(0);
});

test('media library supports adding, reordering, undo delete, persistence across reload, and applying to any template', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto('/zh-tw#media');

  const photos = await makePhotos(page, PHOTOS);
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('library-add-empty').click();
  await (await chooser).setFiles(photos);

  const tiles = page.getByTestId('library-tile');
  await expect(tiles).toHaveCount(6);
  await expect(page.getByTestId('desktop-tab-badge-media')).toHaveText('6');

  // Reorder the 6th tile to the 1st position.
  await dragTile(page, 5, 0);
  await expect.poll(() =>
    tiles.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-name'))),
  ).toEqual(['photo-6.jpg', 'photo-1.jpg', 'photo-2.jpg', 'photo-3.jpg', 'photo-4.jpg', 'photo-5.jpg']);

  // Remove the 2nd item and restore it with Undo.
  await tiles.nth(1).getByRole('button', { name: '刪除第 2 個素材' }).click();
  await expect(tiles).toHaveCount(5);
  await page.getByTestId('library-undo-bar').getByRole('button', { name: '復原' }).click();
  await expect(tiles).toHaveCount(6);

  // Order survives a full page reload.
  await page.waitForTimeout(250);
  await page.reload();
  await expect(tiles).toHaveCount(6);
  expect(
    await tiles.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-name'))),
  ).toEqual(['photo-6.jpg', 'photo-1.jpg', 'photo-2.jpg', 'photo-3.jpg', 'photo-4.jpg', 'photo-5.jpg']);

  // Return to Home, confirm ready banner, minimum badges, and apply pooled media to a chosen template.
  await page.getByRole('button', { name: '去選模板套用' }).click();
  await expect(page.getByTestId('home-library-banner')).toContainText('素材庫已備妥 6 個素材');
  await expect(page.locator('[data-testid="template-card"][data-id="love-film"] [data-testid="template-min-badge"]')).toHaveText('至少 18 個');
  await expect(page.locator('[data-testid="template-card"][data-id="love-film"] [data-testid="template-min-badge"]')).not.toHaveAttribute('data-ready', 'true');
  await expect(page.locator('[data-testid="template-card"][data-id="calling"] [data-testid="template-min-badge"]')).toHaveText('至少 61 個');
  await expect(page.locator('[data-testid="template-card"][data-id="calling"] [data-testid="template-min-badge"]')).not.toHaveAttribute('data-ready', 'true');

  await page.locator('[data-testid="template-card"][data-id="nest"] button').first().click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: '用素材庫的 6 個素材開始' }).click();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'nest');

  // Confirm editor received the exact reordered list, and editing inside the editor does not mutate Media Library.
  await page.getByRole('button', { name: '素材', exact: true }).click();
  expect(
    await page.getByTestId('photo-tile').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-name'))),
  ).toEqual(['photo-6.jpg', 'photo-1.jpg', 'photo-2.jpg', 'photo-3.jpg', 'photo-4.jpg', 'photo-5.jpg']);
  await page.getByRole('dialog', { name: '素材' }).getByRole('button', { name: '刪除第 1 個素材', exact: true }).click();
  await expect(page.getByTestId('photo-tile')).toHaveCount(5);
  await page.getByRole('button', { name: '完成', exact: true }).click();

  // Save draft -> lands in Drafts tab with Delete Draft support.
  await page.getByRole('button', { name: '回上一頁' }).click();
  await page.getByRole('alertdialog', { name: '回首頁？' }).getByRole('button', { name: '儲存草稿' }).click();
  await expect(page.getByTestId('active-draft-card')).toBeVisible();
  await expect(page.getByTestId('active-draft-card')).toContainText('5 個素材');
  await expect(page.getByTestId('desktop-tab-badge-drafts')).toHaveText('1');

  // Verify Media Library kept all 6 original items independently of the draft edit.
  await page.getByTestId('desktop-tab-media').click();
  await expect(tiles).toHaveCount(6);
  expect(
    await tiles.evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-name'))),
  ).toEqual(['photo-6.jpg', 'photo-1.jpg', 'photo-2.jpg', 'photo-3.jpg', 'photo-4.jpg', 'photo-5.jpg']);

  // Return to Drafts and delete the saved draft.
  await page.getByTestId('desktop-tab-drafts').click();
  await page.getByRole('button', { name: '刪除草稿' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '刪除', exact: true }).click();
  await expect(page.getByTestId('active-draft-card')).toHaveCount(0);
  await expect(page.getByTestId('drafts-empty')).toBeVisible();
});

test('mobile StoryViewer picker works right after swipe and across saved-draft confirmation, and mobile export settings stay above the editor', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/zh-tw');

  // 1. Mobile StoryViewer: swipe and immediately tap 選取照片或影片 (must not be swallowed during settle).
  await page.locator('[data-testid="template-card"][data-id="vlog-three"] button').first().click();
  const stage = page.getByTestId('story-stage');
  await expect(stage).toBeVisible();
  const box = (await stage.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5, { steps: 5 });
  await page.mouse.up();
  await page.waitForTimeout(60);

  const photos = await makeMany(page, 6);
  const swipePick = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /模板選素材|選取照片或影片/ }).click();
  await (await swipePick).setFiles(photos);
  await expect(page.getByTestId('preview-canvas')).toBeVisible({ timeout: 15_000 });

  // 2. Save a draft so StoryViewer hits the existing-draft AlertDialog flow.
  await page.getByRole('button', { name: '回上一頁' }).click();
  await page.getByRole('alertdialog', { name: '回首頁？' }).getByRole('button', { name: '儲存草稿' }).click();
  await expect(page.getByTestId('active-draft-card')).toBeVisible();

  await page.getByTestId('mobile-tab-home').click();
  await page.locator('[data-testid="template-card"][data-id="vlog-three"] button').first().click();
  await expect(stage).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /模板選素材|選取照片或影片/ }).click();
  const draftAlert = page.getByRole('alertdialog');
  await expect(draftAlert).toBeVisible();
  // Escape dismisses only the draft alert, keeping StoryViewer open.
  await page.keyboard.press('Escape');
  await expect(draftAlert).toHaveCount(0);
  await expect(stage).toBeVisible();

  // Confirming 取代草稿 closes the modal dialog cleanly and launches the file picker.
  await page.getByRole('dialog').getByRole('button', { name: /模板選素材|選取照片或影片/ }).click();
  await expect(draftAlert).toBeVisible();
  const afterDraftPick = page.waitForEvent('filechooser');
  await draftAlert.getByRole('button', { name: '取代草稿' }).click();
  await afterDraftPick;

  // Close StoryViewer and enter Memories To Remember sample mode.
  await page.getByRole('button', { name: '關閉' }).click();
  await page.locator('[data-testid="template-card"][data-id="cinema-memories"] button').first().click();
  await page.getByRole('button', { name: '用範例照片試玩' }).click();
  await expect(page.getByTestId('preview-canvas')).toBeVisible({ timeout: 15_000 });

  // 3. Tapping 製作影片 on mobile must paint the Export Settings sheet ABOVE .editor (never buried behind z-index).
  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  const exportSheet = page.getByRole('dialog', { name: '匯出設定', exact: true });
  await expect(exportSheet).toBeVisible();
  await expect(exportSheet.getByRole('textbox', { name: '檔案名稱' })).toBeVisible();
  await expect(exportSheet.getByRole('combobox', { name: '匯出解析度' })).toHaveValue('2160');
  await expect(exportSheet.getByRole('button', { name: '開始匯出', exact: true })).toBeVisible();

  const layering = await exportSheet.evaluate((dialog) => {
    const backdrop = dialog.parentElement!;
    const editor = document.querySelector<HTMLElement>('[inert]');
    const editorZ = editor ? getComputedStyle(editor).zIndex : null;
    const backdropZ = getComputedStyle(backdrop).zIndex;
    return {
      portaledToBody: backdrop.parentElement === document.body,
      editorZ,
      backdropZ,
      editorCoversBackdrop: editorZ !== null && editorZ !== 'auto' && Number(editorZ) >= Number(backdropZ),
    };
  });
  expect(layering.portaledToBody).toBe(true);
  expect(layering.editorCoversBackdrop).toBe(false);
  expect(Number(layering.backdropZ)).toBeGreaterThanOrEqual(50);

  // Cancel export settings, confirm editor responds again, and verify Text sheet also renders above .editor.
  await exportSheet.getByRole('button', { name: '取消', exact: true }).click();
  await expect(exportSheet).toHaveCount(0);
  await page.getByRole('button', { name: '文字', exact: true }).click();
  const textSheet = page.getByRole('dialog');
  await expect(textSheet).toBeVisible();
  const textLayering = await textSheet.evaluate((dialog) => {
    const backdrop = dialog.parentElement!;
    const editor = document.querySelector<HTMLElement>('[inert]');
    const editorZ = editor ? getComputedStyle(editor).zIndex : null;
    const backdropZ = getComputedStyle(backdrop).zIndex;
    return {
      portaledToBody: backdrop.parentElement === document.body,
      covered: editorZ !== null && editorZ !== 'auto' && Number(editorZ) >= Number(backdropZ),
    };
  });
  expect(textLayering.portaledToBody).toBe(true);
  expect(textLayering.covered).toBe(false);
  await textSheet.getByRole('button', { name: '完成', exact: true }).click();

  // 4. On a small phone (375x667), Template & Music tab keeps vertical preview readable, scrolls above the bottom bar, and supports Compatible-only filter.
  await page.setViewportSize({ width: 375, height: 667 });
  await page.getByRole('button', { name: '模板與配樂', exact: true }).click();
  const compatibleToggle = page.getByTestId('filter-compatible-only');
  await expect(compatibleToggle).toBeVisible();
  const layout = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLElement>('[data-testid="preview-canvas"]');
    const dockContent = document.querySelector<HTMLElement>('[data-settings="true"] [data-settings="true"]');
    const bottom = document.querySelector<HTMLElement>('[data-return="make"]')?.parentElement;
    return {
      previewHeight: canvas ? canvas.getBoundingClientRect().height : 0,
      dockBottom: dockContent ? dockContent.getBoundingClientRect().bottom : 0,
      bottomTop: bottom ? bottom.getBoundingClientRect().top : 0,
    };
  });
  expect(layout.previewHeight).toBeGreaterThanOrEqual(135);
  expect(layout.dockBottom).toBeLessThanOrEqual(layout.bottomTop + 1);

  const allTemplateCount = await page.locator('[role="group"][aria-label="模板"] button[data-template-id]').count();
  await compatibleToggle.click();
  await expect(compatibleToggle).toHaveAttribute('aria-pressed', 'true');
  const compatibleCount = await page.locator('[role="group"][aria-label="模板"] button[data-template-id]').count();
  expect(compatibleCount).toBeGreaterThan(0);
  expect(compatibleCount).toBeLessThan(allTemplateCount);
  const all = page.getByRole('button', { name: '全部', exact: true });
  await expect(all).toHaveAttribute('aria-pressed', 'false');
  await compatibleToggle.click();
  await expect(compatibleToggle).toHaveAttribute('aria-pressed', 'false');
  const cards = page.locator('[role="group"][aria-label="模板"] button[data-template-id]');
  await expect(cards).toHaveCount(allTemplateCount);
  await compatibleToggle.click();
  await all.click();
  await expect(compatibleToggle).toHaveAttribute('aria-pressed', 'false');
  await expect(cards).toHaveCount(allTemplateCount);
});

test('curated shelves, category pills, music vibe filters, hover audio toggle, swipe-listen, and similar switcher work cleanly', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/zh-tw');

  // 1. Featured repeats recommendations from the main shelves, which remain disjoint.
  const shelves = page.getByTestId('template-shelf');
  await expect(shelves).toHaveCount(7);
  await expect(shelves.first()).toHaveAttribute('data-shelf', 'featured');
  await expect(shelves.first().getByRole('heading', { level: 2 })).toHaveText('精選模板');
  await expect(shelves.nth(1)).toHaveAttribute('data-shelf', 'fast-beat');
  await expect(shelves.nth(1).getByRole('heading', { level: 2 })).toHaveText('回顧');
  await expect(shelves.nth(2)).toHaveAttribute('data-shelf', 'cinema');
  await expect(shelves.nth(2).getByRole('heading', { level: 2 })).toHaveText('電影感');
  const widescreenShelf = page.locator('[data-testid="template-shelf"][data-shelf="widescreen"]');
  await expect(widescreenShelf.locator('[data-testid="template-card"][data-id="cinema"]')).toBeVisible();
  await expect(widescreenShelf.locator('[data-testid="template-card"][data-id="shibuya-night"]')).toBeVisible();
  const series = shelves.nth(3);
  await expect(series).toHaveAttribute('data-shelf', 'take-me');
  const ids = (cards: import('@playwright/test').Locator) => cards.evaluateAll(nodes => nodes.map(n => n.getAttribute('data-id')));
  expect(await ids(series.getByTestId('template-card'))).toEqual([
    'to-the-moon', 'alive-lyric', 'alive-ghost', 'alive-condensed-wide', 'alive-serif-wide',
  ]);
  const featured = await ids(shelves.first().getByTestId('template-card'));
  const primary = await ids(page.locator('[data-shelf]:not([data-shelf="featured"]) [data-testid="template-card"]'));
  expect(new Set(primary).size).toBe(primary.length);
  expect(featured).toContain('to-the-moon');
  expect(primary).toEqual(expect.arrayContaining(featured));
  for (const id of ['photo-dump', 'here-with-me', 'film-trip', 'vlog-one']) {
    expect(featured).not.toContain(id);
    expect(primary).toContain(id);
  }

  // 1b. Both copies share one favorite.
  const loveStar = shelves.first().locator('[data-testid="template-star"][data-star-id="love-film"]');
  await loveStar.click();
  await expect(loveStar).toHaveAttribute('aria-pressed', 'true');
  await expect(shelves.nth(2).locator('[data-star-id="love-film"]')).toHaveAttribute('aria-pressed', 'true');
  const starredPill = page.getByTestId('category-pill-starred');
  await expect(starredPill).toContainText('1');

  await page.getByTestId('swipe-listen-btn').click();
  const starPreviewDialog = page.getByRole('dialog');
  await expect(starPreviewDialog).toBeVisible();
  const storyStar = starPreviewDialog.getByTestId('story-star-button');
  await storyStar.click();
  await expect(storyStar).toHaveAttribute('aria-pressed', 'true');
  await starPreviewDialog.getByRole('button', { name: '關閉' }).click();
  await expect(starredPill).toContainText('2');

  await page.reload();
  await expect(page.getByTestId('category-pill-starred')).toContainText('2');
  await page.getByTestId('category-pill-starred').click();
  await expect(page.getByTestId('template-card')).toHaveCount(2);
  await page.locator('[data-testid="template-star"][data-star-id="love-film"]').click();
  await expect(page.getByTestId('template-card')).toHaveCount(1);
  await page.getByRole('button', { name: '回到策展瀏覽' }).click();
  await expect(page.getByTestId('template-shelf')).toHaveCount(7);

  // 2. Category pill switches to full filtered grid, and Back returns to curated shelves.
  await page.getByTestId('category-pill-widescreen').click();
  await expect(page.getByTestId('filtered-results')).toBeVisible();
  await expect(page.getByTestId('template-shelf')).toHaveCount(0);
  await expect(page.locator('[data-testid="template-card"][data-id="cinema"]')).toBeVisible();
  await expect(page.locator('[data-testid="template-card"][data-id="love-film"]')).toHaveCount(0);
  await page.getByRole('button', { name: '回到策展瀏覽' }).click();
  await expect(page.getByTestId('template-shelf')).toHaveCount(7);

  // 3. Advanced filter drawer filters by music vibe.
  await page.getByTestId('discovery-filter-toggle').click();
  await expect(page.getByTestId('discovery-filter-panel')).toBeVisible();
  await page.getByTestId('vibe-chip-high-energy').click();
  const vibes = await page.getByTestId('template-card').evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-vibe')));
  expect(vibes.length).toBeGreaterThan(0);
  expect(vibes.every((v) => v === 'high-energy')).toBe(true);
  await page.getByRole('button', { name: '重設' }).click();
  await expect(page.getByTestId('template-shelf')).toHaveCount(7);

  // 4. Desktop hover-listen toggle flips cleanly.
  const hoverToggle = page.getByTestId('hover-audio-toggle');
  await expect(hoverToggle).toHaveAttribute('aria-pressed', 'false');
  await hoverToggle.click();
  await expect(hoverToggle).toHaveAttribute('aria-pressed', 'true');

  // 5. Swipe & listen button opens StoryViewer with Similar vibes quick-jump chips.
  await page.getByTestId('swipe-listen-btn').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const initialName = await dialog.getAttribute('aria-label');
  const similarStrip = dialog.getByTestId('story-similar-strip');
  await expect(similarStrip).toBeVisible();
  const firstSimilar = similarStrip.getByRole('button').first();
  await firstSimilar.click();
  await expect(dialog).not.toHaveAttribute('aria-label', initialName!);
  await dialog.getByRole('button', { name: '關閉' }).click();

  // 6. Adding 12 items to Media Library unlocks the dynamic "Fits your 12 items" category pill.
  await page.getByTestId('desktop-tab-media').click();
  const photos = await makeMany(page, 12);
  const chooser = page.waitForEvent('filechooser');
  await page.getByTestId('library-add-empty').click();
  await (await chooser).setFiles(photos);
  await expect(page.getByTestId('library-tile')).toHaveCount(12);
  await page.getByRole('button', { name: '去選模板套用' }).click();

  const fitsPill = page.getByTestId('category-pill-fits-library');
  await expect(fitsPill).toBeVisible();
  await fitsPill.click();
  const mins = await page
    .locator('[data-testid="template-card"] [data-testid="template-min-badge"]')
    .evaluateAll((nodes) => nodes.map((n) => Number(n.getAttribute('data-min'))));
  expect(mins.length).toBeGreaterThanOrEqual(3);
  expect(mins.every((m) => m <= 12)).toBe(true);
});
