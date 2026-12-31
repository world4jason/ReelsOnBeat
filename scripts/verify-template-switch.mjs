import { verificationUrl } from './verification/studio.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = await verificationUrl();
const browser = await chromium.launch({ channel: 'chrome' });

async function makeImages(page, count) {
  const files = await page.evaluate(async count => {
    const result = [];
    for (let index = 1; index <= count; index++) {
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 960;
      const context = canvas.getContext('2d');
      context.fillStyle = 'hsl(' + (index * 47 % 360) + ' 70% 43%)';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#fff';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.font = 'bold 190px sans-serif';
      context.fillText(String(index).padStart(2, '0'), 320, 480);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      result.push({
        name: 'switch-' + String(index).padStart(2, '0') + '.png',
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
  await page.locator('[data-testid="preview-canvas"][data-template="' + id + '"]')
    .waitFor({ timeout: 60000 });
}

async function switchTemplate(page, id, name) {
  const choice = page.getByRole('button', { name, exact: true });
  await choice.scrollIntoViewIfNeeded();
  await choice.click();
  await page.waitForFunction(id =>
    document.querySelector('[data-testid="preview-canvas"]')?.dataset.template === id, id);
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

async function photoOrder(page) {
  return page.getByRole('region', { name: '時間軸', exact: true })
    .locator('button[aria-label^="替換第 "] img')
    .evaluateAll(images => images.map(image => image.src));
}

async function readUsage(page) {
  const spans = await page.getByTestId('rendered-timeline')
    .locator('[data-photo-index]').evaluateAll(segments => segments.map(segment => ({
      index: Number(segment.dataset.photoIndex),
      start: Number(segment.dataset.startFrame),
      end: Number(segment.dataset.endFrame),
    })));
  const counts = new Map();
  for (const span of spans) counts.set(span.index, (counts.get(span.index) ?? 0) + 1);
  return {
    spans,
    used: counts.size,
    repeated: [...counts.values()].filter(count => count > 1).length,
    length: Number(await page.getByTestId('cut-length').getAttribute('data-frames')),
  };
}

async function addFiles(page, files) {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /從第 .* 張開始新增素材，可多選/ }).last().click();
  await (await chooser).setFiles(files);
}

async function verifySwitches(files) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));

  await enterEditor(page, 'cinema', files.slice(0, 40));
  const track = page.getByRole('region', { name: '時間軸', exact: true });
  const addTile = track.locator('button[aria-label^="從第 "]');
  const marked = track.locator('button[data-omitted]');
  const cinemaInitial = await readUsage(page);
  const initialOrder = await photoOrder(page);
  assert.equal(await photoCount(page), 40);
  assert.equal(cinemaInitial.used, 40, 'cinema must place all 40 supplied photos');
  assert.equal(initialOrder.length, 40);

  await switchTemplate(page, 'keep-smiling', '永遠微笑');
  assert.equal(await marked.count(), 16);
  assert.equal(await addTile.count(), 0);
  const keepSmiling = await readUsage(page);
  assert.equal(await photoCount(page), 40, 'switching templates must retain every uploaded photo');
  assert.equal(keepSmiling.used, 24, '永遠微笑 has capacity for 24 photos in 60 seconds');
  assert.match(await page.getByTestId('usage-notice').innerText(), /16 個素材未排入/);

  await switchTemplate(page, 'calling', '來年呼喚');
  assert.equal(await addTile.count(), 1);
  assert.equal(await marked.count(), 0);
  assert.equal(await track.locator('button[aria-label^="刪除第 "]').count(), 0);
  const callingAtForty = await readUsage(page);
  assert.equal(await photoCount(page), 40);
  assert.equal(callingAtForty.spans.length, 40, '來年呼喚 uses each supplied photo once while below the source minimum');
  assert.equal(callingAtForty.used, 40);
  assert.equal(callingAtForty.repeated, 0);
  assert.equal(await page.getByRole('button', { name: /補 21 個素材/ }).count(), 1,
    '40 photos must expose the action to add the 21 still required');

  await switchTemplate(page, 'cinema', '年度電影');
  const cinemaReturned = await readUsage(page);
  assert.equal(await photoCount(page), 40);
  assert.equal(cinemaReturned.length, cinemaInitial.length, 'returning to cinema must restore its 40-photo duration');
  assert.deepEqual(await photoOrder(page), initialOrder, 'template switching must preserve the original photo order');
  assert.equal(cinemaReturned.used, 40);

  await switchTemplate(page, 'calling', '來年呼喚');
  const addMissing = page.getByRole('button', { name: /補 21 個素材/ });
  await addMissing.waitFor();
  await addFiles(page, files.slice(40, 61));
  await waitForPhotoCount(page, 61);
  const callingAtSixtyOne = await readUsage(page);
  assert.equal(callingAtSixtyOne.used, 61, 'adding the 21 missing items must fill all calling positions');
  assert.equal(callingAtSixtyOne.repeated, 0);

  await switchTemplate(page, 'cinema', '年度電影');
  const cinemaAtSixtyOne = await readUsage(page);
  assert.equal(await photoCount(page), 61, 'switching back must preserve all 61 input items');
  assert.deepEqual((await photoOrder(page)).slice(0, 40), initialOrder);
  assert.ok(cinemaAtSixtyOne.length <= 60 * 30, 'a template switch must respect the 60-second ceiling');
  assert.equal(cinemaAtSixtyOne.used, 61);
  assert.equal(await page.getByTestId('usage-notice').count(), 0);

  // Multi-selection crossing the limit retains extras for a different template.
  await addFiles(page, files.slice(61, 97));
  await waitForPhotoCount(page, 97);
  assert.equal(await addTile.count(), 0);
  assert.equal(await marked.count(), 0);
  assert.equal((await readUsage(page)).used, 97);
  await track.getByRole('button', { name: '刪除第 97 個素材' }).click();
  await waitForPhotoCount(page, 96);
  await addFiles(page, files.slice(96, 98));
  await waitForPhotoCount(page, 98);
  assert.equal(await marked.count(), 1);
  assert.equal(await addTile.count(), 0);
  assert.equal((await readUsage(page)).used, 97);
  await switchTemplate(page, 'calling', '來年呼喚');
  assert.equal((await readUsage(page)).used, 98);
  assert.equal(await marked.count(), 0);
  assert.equal(await addTile.count(), 1);
  console.log('Cinema 97 → 96 → 98; calling uses all 98 photos.');
  assert.deepEqual(errors, [], 'switching templates should not throw browser errors');
  console.log('Template switch retained 40 photos and their order; 61-photo extension was reported accurately', {
    keepSmilingUsed: keepSmiling.used,
    callingAtForty: { used: callingAtForty.used, repeated: callingAtForty.repeated },
    cinemaAtSixtyOne: { used: cinemaAtSixtyOne.used, omitted: 61 - cinemaAtSixtyOne.used },
  });
  await context.close();
}

try {
  const context = await browser.newContext();
  const generator = await context.newPage();
  const files = await makeImages(generator, 98);
  await context.close();
  await verifySwitches(files);
  console.log('Template switch regression passed');
} finally {
  await browser.close();
}
