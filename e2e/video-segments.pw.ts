import { expect, test, type Locator, type Page } from '@playwright/test';
import { makeMany, pickPhotos, SMALL } from './fixtures/photos';
import { colourClip } from './helpers/mp4';
import { waitForDraft } from './helpers/draft';

async function pinchZoom(frame: Locator, output: Locator) {
  const bounds = await frame.boundingBox();
  expect(bounds).not.toBeNull();
  const centerX = bounds!.x + bounds!.width / 2;
  const centerY = bounds!.y + bounds!.height / 2;
  const browser = frame.page().context().browser()?.browserType().name();
  if (browser === 'chromium') {
    const cdp = await frame.page().context().newCDPSession(frame.page());
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [
      { x: centerX - 20, y: centerY, id: 1 }, { x: centerX + 20, y: centerY, id: 2 },
    ] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [
      { x: centerX - 50, y: centerY, id: 1 }, { x: centerX + 50, y: centerY, id: 2 },
    ] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  } else {
    await frame.evaluate((element, point) => {
      const surface = element as HTMLElement;
      // WebKit's Playwright API has no multi-touch action, so use touch PointerEvents there.
      surface.setPointerCapture = () => {};
      const emit = (type: string, pointerId: number, clientX: number) => surface.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, pointerId, pointerType: 'touch', isPrimary: pointerId === 1,
        clientX, clientY: point.y, button: 0, buttons: type === 'pointerup' ? 0 : 1,
      }));
      emit('pointerdown', 1, point.x - 20);
      emit('pointerdown', 2, point.x + 20);
      emit('pointermove', 1, point.x - 50);
      emit('pointermove', 2, point.x + 50);
      emit('pointerup', 1, point.x - 50);
      emit('pointerup', 2, point.x + 50);
    }, { x: centerX, y: centerY });
  }
  await expect.poll(() => output.innerText()).not.toBe('100%');
}

async function moveRange(slider: Locator, direction: 'ArrowLeft' | 'ArrowRight', steps: number) {
  await slider.focus();
  for (let index = 0; index < steps; index++) await slider.press(direction);
}

async function openFraming(page: Page, index: number) {
  await page.getByRole('button', { name: /構圖/ }).nth(index).click();
  return page.getByRole('dialog', { name: '調整構圖' });
}

test('pinch framing and video segment edits apply, cancel, and survive a draft reload', async ({ page }) => {
  await page.goto('/zh-tw');
  const photos = await makeMany(page, 8, SMALL.slice(0, 2));
  const clip = await colourClip(page, 30, 20);
  const items = [...photos.slice(0, 4), clip, ...photos.slice(5)];
  await page.locator('[data-testid="template-card"][data-id="retro-play"]').getByRole('button').click();
  await pickPhotos(page, items, /^用復古放映室模板選素材$/);
  await expect(page.getByRole('button', { name: '8 個素材', exact: true })).toBeVisible();

  await expect(page.getByRole('button', { name: /構圖/ })).toHaveCount(8);
  const initialVideoHint = page.getByTestId('video-timing-hint').first();
  await expect(initialVideoHint).toHaveAttribute('data-kind', 'trimmed');
  await expect(initialVideoHint).toHaveText('自動裁切至 2.1 秒');

  let framing = await openFraming(page, 0);
  const photoZoom = framing.locator('output');
  await expect(photoZoom).toHaveText('100%');
  await pinchZoom(framing.getByTestId('framing-frame'), photoZoom);
  const appliedPhotoZoom = await photoZoom.innerText();
  expect(Number.parseInt(appliedPhotoZoom, 10)).toBeGreaterThan(100);
  await framing.getByRole('button', { name: '套用構圖' }).click();

  // A closed dialog discards a new zoom while keeping the last applied value.
  framing = await openFraming(page, 0);
  await expect(framing.locator('output')).toHaveText(appliedPhotoZoom);
  const photoSlider = framing.locator('input[type="range"]');
  await photoSlider.focus();
  await photoSlider.press('Home');
  await expect(framing.locator('output')).toHaveText('100%');
  await framing.getByRole('button', { name: '關閉' }).click();
  framing = await openFraming(page, 0);
  await expect(framing.locator('output')).toHaveText(appliedPhotoZoom);
  await framing.getByRole('button', { name: '關閉' }).click();

  framing = await openFraming(page, 4);
  const videoFrame = framing.getByTestId('framing-frame');
  const videoZoomOutput = framing.locator('output');
  await expect(videoFrame.getByTestId('video-segment-preview')).toBeVisible();
  await pinchZoom(videoFrame, videoZoomOutput);
  const appliedVideoZoom = await videoZoomOutput.innerText();
  expect(Number.parseInt(appliedVideoZoom, 10)).toBeGreaterThan(100);

  const segmentStart = framing.getByTestId('video-segment-start');
  const segmentEnd = framing.getByTestId('video-segment-end');
  const extend = framing.getByTestId('video-extend');
  await moveRange(segmentStart, 'ArrowRight', 3);
  await moveRange(segmentEnd, 'ArrowLeft', 3);
  const appliedStart = Number(await segmentStart.inputValue());
  const appliedEnd = Number(await segmentEnd.inputValue());
  expect(appliedStart).toBeGreaterThan(0);
  expect(appliedEnd).toBeLessThan(20);
  expect(appliedStart).toBeLessThan(appliedEnd);
  await expect(extend).toBeEnabled();
  await expect(extend).not.toBeChecked();
  await extend.check();
  await framing.getByRole('button', { name: '套用構圖' }).click();

  // Segment and extension edits are committed together with the video framing.
  framing = await openFraming(page, 4);
  expect(Number(await framing.getByTestId('video-segment-start').inputValue())).toBe(appliedStart);
  expect(Number(await framing.getByTestId('video-segment-end').inputValue())).toBe(appliedEnd);
  await expect(framing.getByTestId('video-extend')).toBeChecked();
  await expect(framing.locator('output')).toHaveText(appliedVideoZoom);

  // Cancel another segment selection and extension toggle; the committed edit must remain.
  const cancelStart = framing.getByTestId('video-segment-start');
  await cancelStart.focus();
  await cancelStart.press('Home');
  await framing.getByTestId('video-extend').uncheck();
  await framing.getByRole('button', { name: '關閉' }).click();
  framing = await openFraming(page, 4);
  await expect(framing.getByTestId('video-segment-start')).toHaveValue(String(appliedStart));
  await expect(framing.getByTestId('video-segment-end')).toHaveValue(String(appliedEnd));
  await expect(framing.getByTestId('video-extend')).toBeChecked();
  await expect(framing.locator('output')).toHaveText(appliedVideoZoom);
  await framing.getByRole('button', { name: '關閉' }).click();

  await page.getByRole('button', { name: '回上一頁' }).click();
  const exit = page.getByRole('alertdialog', { name: '回首頁？' });
  await exit.getByRole('button', { name: '儲存草稿' }).click();
  const resume = page.getByRole('button', { name: '繼續編輯', exact: true });
  await expect(resume).toBeVisible();
  await waitForDraft(page, 8);
  await page.reload();
  await expect(resume).toBeVisible();
  await resume.click();

  await expect(page.getByRole('button', { name: /構圖/ })).toHaveCount(8);
  framing = await openFraming(page, 0);
  await expect(framing.locator('output')).toHaveText(appliedPhotoZoom);
  await framing.getByRole('button', { name: '關閉' }).click();
  framing = await openFraming(page, 4);
  await expect(framing.getByTestId('video-segment-start')).toHaveValue(String(appliedStart));
  await expect(framing.getByTestId('video-segment-end')).toHaveValue(String(appliedEnd));
  await expect(framing.getByTestId('video-extend')).toBeChecked();
  await expect(framing.locator('output')).toHaveText(appliedVideoZoom);
});
