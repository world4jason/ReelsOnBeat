import { verificationUrl } from './verification/studio.mjs';
import { runExport } from './verification/export-lease.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { runExport } from './verification/export-lease.mjs';

const origin = await verificationUrl('verify-media-usage');
const browser = await chromium.launch({ channel: 'chrome' });

async function makeImages(page, count) {
  const files = await page.evaluate(async count => {
    const result = [];
    for (let index = 1; index <= count; index++) {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 960;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'hsl(' + (index * 47 % 360) + ' 70% 43%)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 190px sans-serif';
      ctx.fillText(String(index).padStart(2, '0'), 320, 480);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      result.push({
        name: 'usage-' + String(index).padStart(2, '0') + '.png',
        mimeType: 'image/png',
        buffer: Array.from(new Uint8Array(await blob.arrayBuffer())),
      });
    }
    return result;
  }, count);
  return files.map(file => ({ ...file, buffer: Buffer.from(file.buffer) }));
}

async function enterEditor(page, id, files) {
  await page.goto(origin);
  await page.locator('[data-testid="template-card"][data-id="' + id + '"]')
    .getByRole('button').first().click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /選(?:照片|素材)/ }).click();
  await (await chooser).setFiles(files);
}

async function addFiles(page, files) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /從第 .* 張開始新增素材，可多選/ }).last().click();
  await (await chooser).setFiles(files);
}

async function photoCount(page) {
  return page.getByRole('region', { name: '時間軸', exact: true })
    .locator('button[aria-label^="替換第 "]').count();
}

async function waitForPhotoCount(page, expected) {
  await page.waitForFunction(count =>
    document.querySelector('section[aria-label="時間軸"]')
      ?.querySelectorAll('button[aria-label^="替換第 "]').length === count, expected);
}

async function readUsage(page, id) {
  let spans = await page.getByTestId('rendered-timeline')
    .locator('[data-photo-index]').evaluateAll(segments => segments.map(segment => ({
      index: Number(segment.dataset.photoIndex),
      start: Number(segment.dataset.startFrame),
      end: Number(segment.dataset.endFrame),
    })));
  if (id === 'cinema') spans = spans.filter(span => span.end > 446);
  const counts = new Map();
  for (const span of spans) counts.set(span.index, (counts.get(span.index) ?? 0) + 1);
  const used = counts.size;
  const repeated = [...counts.values()].filter(count => count > 1).length;
  const extraUses = [...counts.values()].reduce((sum, count) => sum + Math.max(0, count - 1), 0);
  return { spans, counts, used, repeated, extraUses };
}

async function assertUsageMatches(page, actual, inputCount) {
  const summary = await page.getByRole('region', { name: '時間軸', exact: true }).innerText();
  assert.match(summary, new RegExp('已排入 ' + actual.used + '／' + inputCount), summary);
  const notice = page.getByTestId('usage-notice');
  const omitted = inputCount - actual.used;
  if (omitted || actual.repeated) {
    const details = page.getByTestId('media-range-desktop-summary').locator('details');
    if (!await details.evaluate(node => node.open)) await details.locator('summary').click();
    const text = await notice.innerText();
    assert.match(text, new RegExp('已排入\\s*' + actual.used + '／' + inputCount), text);
    if (omitted) assert.match(text, new RegExp(omitted + ' 個素材未排入'), text);
    if (actual.repeated) {
      assert.match(text, new RegExp(actual.repeated + ' 個素材重複使用'), text);
      if (actual.extraUses > actual.repeated) {
        assert.match(text, new RegExp('共多用 ' + actual.extraUses + ' 次'), text);
      } else {
        assert.doesNotMatch(text, /共多用/, text);
      }
    }
  } else {
    assert.equal(await notice.count(), 0);
  }
}

async function samplePreviewCuts(page, templateId, spans) {
  const pixels = [];
  for (const span of [spans[0], spans[Math.floor(spans.length / 2)], spans.at(-1)]) {
    const frame = Math.min(span.end - 1, span.start + 2);
    await page.getByLabel('時間軸定位', { exact: true }).evaluate((input, target) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, String(target));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, frame);
    await page.waitForTimeout(160);
    const pixel = await page.locator('[data-testid="preview-canvas"][data-template="' + templateId + '"]')
      .evaluate(canvas => Array.from(canvas.getContext('2d').getImageData(5, 5, 1, 1).data));
    pixels.push(pixel.join(','));
  }
  assert.ok(new Set(pixels).size > 1, templateId + ': preview should render different source cuts after seeking');
}

async function verifyExportConfirmation(page, actual, inputCount, id) {
  await page.getByRole('button', { name: '製作影片', exact: true }).click();
  const settings = page.getByRole('dialog', { name: '匯出設定' });
  const omitted = inputCount - actual.used;
  const start = () => settings.getByRole('button', { name: '開始匯出' }).click();
  if (omitted) await start();
  else await runExport(page, start);
  if (omitted) {
    const confirm = page.getByRole('alertdialog');
    await confirm.waitFor();
    assert.match(await confirm.innerText(), new RegExp('有 ' + omitted + ' 個素材未排入'));
    await confirm.getByRole('button', { name: '返回調整', exact: true }).click();
    await confirm.waitFor({ state: 'hidden' });
    return;
  }
  await page.waitForTimeout(300);
  assert.equal(await page.getByRole('alertdialog').count(), 0, id + ': no omitted media should be confirmed');
  const cancel = page.getByRole('button', { name: '取消', exact: true });
  if (await cancel.isVisible().catch(() => false)) await cancel.click();
}

async function verifyFortyCinema(files) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  await enterEditor(page, 'cinema', files.slice(0, 40));
  await page.locator('[data-testid="preview-canvas"][data-template="cinema"]').waitFor({ timeout: 60000 });
  const actual = await readUsage(page, 'cinema');
  assert.equal(actual.used, 40, '年度電影 should extend its original 36 photo positions to include all 40');
  assert.deepEqual([...actual.counts.keys()].sort((a, b) => a - b),
    Array.from({ length: 40 }, (_, index) => index));
  await assertUsageMatches(page, actual, 40);

  await samplePreviewCuts(page, 'cinema', actual.spans);
  await verifyExportConfirmation(page, actual, 40, 'cinema');
  console.log('cinema 40 photos', { used: actual.used, omitted: 40 - actual.used });
  await context.close();
}

async function verifyOverCapacityWarning(files) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  await enterEditor(page, 'keep-smiling', files.slice(0, 40));
  await page.locator('[data-testid="preview-canvas"][data-template="keep-smiling"]').waitFor({ timeout: 60000 });
  const actual = await readUsage(page, 'keep-smiling');
  assert.ok(actual.used < 40, '永遠微笑 should cap the 40-input example to its current rendered duration');
  assert.equal(actual.repeated, 0, 'unused inputs should be reported as omitted, not repeated');
  await assertUsageMatches(page, actual, 40);
  await verifyExportConfirmation(page, actual, 40, 'keep-smiling');
  console.log('keep-smiling over-capacity warning', { used: actual.used, omitted: 40 - actual.used });
  await context.close();
}

async function verifyCallingBelowFloor(files) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  await enterEditor(page, 'calling', files.slice(0, 40));
  const addMissing = page.getByRole('button', { name: /補 21 個素材/ });
  await addMissing.waitFor();
  assert.equal(await addMissing.isEnabled(), true, '40 photos should offer a direct way to add the missing 21');
  const beforeAdd = await readUsage(page);
  assert.equal(beforeAdd.used, 40, 'the preview should include all distinct 40-photo inputs');
  assert.equal(beforeAdd.spans.length, 40, 'the short calling cut uses the intro and each available photo once');
  assert.equal(beforeAdd.repeated, 0, 'the short calling cut should not cycle through the supplied photos');
  assert.equal(beforeAdd.extraUses, 0);
  assert.ok(beforeAdd.spans.at(-1).end < 1066, 'the short calling cut ends before the full source duration');
  await assertUsageMatches(page, beforeAdd, 40);
  await samplePreviewCuts(page, 'calling', beforeAdd.spans);
  const chooser = page.waitForEvent('filechooser');
  await addMissing.click();
  await (await chooser).setFiles(files.slice(40, 61));
  await page.locator('[data-testid="preview-canvas"][data-template="calling"]').waitFor({ timeout: 60000 });
  assert.equal(await photoCount(page), 61, 'the 40-photo project should reach its 61-item minimum after adding 21');
  const actual = await readUsage(page, 'calling');
  assert.equal(actual.used, 61, 'all 61 items should be represented in the calling preview');
  await assertUsageMatches(page, actual, 61);
  await verifyExportConfirmation(page, actual, 61, 'calling');
  console.log('calling 40 → 61 photos', { used: actual.used, repeated: actual.repeated, extraUses: actual.extraUses });
  await context.close();
}


async function verifyCallingTwelvePhotoSample() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  await page.goto(origin);
  await page.locator('[data-testid="template-card"][data-id="calling"]')
    .getByRole('button').first().click();
  await page.getByRole('dialog').getByRole('button', { name: '用範例試編' }).click();
  await page.locator('[data-testid="preview-canvas"][data-template="calling"]').waitFor({ timeout: 60000 });
  const actual = await readUsage(page, 'calling');
  assert.equal(actual.used, 12, 'the sample editor should use its twelve photos');
  assert.equal(actual.spans.length, 12, 'the sample editor should have one opening and eleven unique montage slots');
  assert.equal(actual.repeated, 0, 'the sample editor should not repeat its twelve photos');
  assert.ok(actual.spans.at(-1).end < 1066, 'the sample export timeline must end before the original 35.53 seconds');
  assert.equal(await page.getByRole('button', { name: '製作影片', exact: true }).isEnabled(), true,
    'sample export should remain available');
  console.log('calling sample 12 photos', { used: actual.used, frames: actual.spans.at(-1).end });
  await context.close();
}

async function verifyFloorAddRemove(id, minimum, files) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  await enterEditor(page, id, files.slice(0, minimum - 1));

  const addMissing = page.getByRole('button', { name: new RegExp('補 1 個素材') });
  await addMissing.waitFor();
  const chooser = page.waitForEvent('filechooser');
  await addMissing.click();
  await (await chooser).setFiles([files[minimum - 1]]);
  await page.locator('[data-testid="preview-canvas"][data-template="' + id + '"]').waitFor({ timeout: 60000 });
  assert.equal(await photoCount(page), minimum, id + ': add action should reach minimum');
  const timeline = page.getByRole('region', { name: '時間軸', exact: true });
  assert.equal(await timeline.locator('button[aria-label^="刪除第 "]').count(), 0,
    id + ': removing at minimum must be unavailable');

  await addFiles(page, [files[minimum]]);
  await waitForPhotoCount(page, minimum + 1);
  assert.equal(await photoCount(page), minimum + 1, id + ': plus should add one item');
  const removeExtra = timeline.getByRole('button', {
    name: '刪除第 ' + (minimum + 1) + ' 個素材',
    exact: true,
  });
  assert.equal(await removeExtra.isEnabled(), true, id + ': item above minimum should be removable');
  await removeExtra.click();
  await waitForPhotoCount(page, minimum);
  assert.equal(await timeline.locator('button[aria-label^="刪除第 "]').count(), 0,
    id + ': removal must stop at minimum');

  console.log(id + ' minimum add/remove passed', minimum);
  await context.close();
}

try {
  const context = await browser.newContext();
  const generator = await context.newPage();
  const files = await makeImages(generator, 62);
  await context.close();

  await verifyFortyCinema(files);
  await verifyOverCapacityWarning(files);
  await verifyCallingTwelvePhotoSample();
  await verifyCallingBelowFloor(files);
  await verifyFloorAddRemove('cinema', 36, files);
  await verifyFloorAddRemove('calling', 61, files);
  console.log('Media usage and minimum regression passed');
} finally {
  await browser.close();
}
