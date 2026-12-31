// PORT=3210 WEBKIT=1 node scripts/preview-profile.mjs calling 30 media/*.jpg
import { chromium, webkit } from 'playwright';
import { resolve } from 'node:path';
import { assertStudioIdentity, studioUrl } from './workspace/config.mjs';
import { enterQueue } from './verification/queue.mjs';

const [template, seconds, ...files] = process.argv.slice(2);
if (!template || !(Number(seconds) > 0) || !files.length) throw Error('Expected template, seconds, and media paths');
await enterQueue('preview-profile', { kind: 'solo' });
await assertStudioIdentity(process.env.PORT ? Number(process.env.PORT) : undefined);
const browser = await (process.env.WEBKIT ? webkit : chromium).launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text().slice(0, 160)); });
  page.on('pageerror', error => console.error(error.message));
  await page.goto(studioUrl(process.env.PORT ? Number(process.env.PORT) : undefined) + '/zh-tw');
  await page.locator('[data-testid="template-card"][data-id="' + template + '"]').getByRole('button').first().click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /選(?:照片|素材)/ }).click();
  await page.evaluate(() => {
    const stats = window.previewStats = { frames: 0, drawsPerSecond: [], maxGapMs: 0, peakBitmapMiB: 0, peakDecoders: 0, peakDecodeQueue: 0, maxDrawMs: 0 };
    let start, previous, allocated = 0, drawing;
    const decoders = new Set();
    if (window.VideoDecoder) {
      const proto = VideoDecoder.prototype;
      const decode = proto.decode, close = proto.close;
      proto.decode = function (chunk) {
        const result = decode.call(this, chunk);
        decoders.add(this);
        let queued = 0;
        for (const decoder of decoders) {
          if (decoder.state === 'closed') decoders.delete(decoder);
          else queued += decoder.decodeQueueSize;
        }
        stats.peakDecoders = Math.max(stats.peakDecoders, decoders.size);
        stats.peakDecodeQueue = Math.max(stats.peakDecodeQueue, queued);
        return result;
      };
      proto.close = function () { decoders.delete(this); return close.call(this); };
    }
    // Page bitmaps only. Excludes decoder buffers, workers and GPU memory.
    const sizes = new WeakMap();
    const create = window.createImageBitmap.bind(window), close = ImageBitmap.prototype.close;
    window.createImageBitmap = async (...args) => {
      const image = await create(...args);
      const bytes = image.width * image.height * 4;
      sizes.set(image, bytes);
      allocated += bytes;
      stats.peakBitmapMiB = Math.max(stats.peakBitmapMiB, Math.round(allocated / 1048576 * 10) / 10);
      return image;
    };
    ImageBitmap.prototype.close = function () {
      allocated -= sizes.get(this) ?? 0;
      sizes.delete(this);
      return close.call(this);
    };
    document.addEventListener('change', event => {
      if (event.target.type === 'file') start = performance.now();
    }, true);
    const transform = CanvasRenderingContext2D.prototype.setTransform;
    CanvasRenderingContext2D.prototype.setTransform = function (...args) {
      if (this.canvas.dataset?.testid === 'preview-canvas') drawing ??= performance.now();
      return transform.apply(this, args);
    };
    new MutationObserver(records => {
      if (!start) return;
      const now = performance.now();
      if (document.querySelector('main')?.dataset.importState === 'completed') stats.readyMs ??= Math.round(now - start);
      for (const { target, attributeName } of records) {
        if (attributeName !== 'data-frame' || target.dataset.testid !== 'preview-canvas') continue;
        stats.firstDrawMs ??= Math.round(now - start);
        if (drawing !== undefined) stats.maxDrawMs = Math.max(stats.maxDrawMs, Math.round(now - drawing));
        drawing = undefined;
        if (!stats.readyMs) continue;
        if (previous && now - previous > stats.maxGapMs) {
          stats.maxGapMs = Math.round(now - previous);
          stats.gapAtFrame = Number(target.dataset.frame);
        }
        previous = now;
        const second = Math.floor((now - start - stats.readyMs) / 1000);
        stats.drawsPerSecond[second] = (stats.drawsPerSecond[second] ?? 0) + 1;
        stats.frames++;
        stats.lastFrame = Number(target.dataset.frame);
        stats.lastDrawAt = Math.round(now);
      }
    }).observe(document.body, { subtree: true, attributeFilter: ['data-frame', 'data-import-state'] });
  });
  await (await chooser).setFiles(files.map(file => resolve(file)));
  await page.waitForFunction(() => window.previewStats.readyMs, undefined, { timeout: 90000 });
  await page.waitForTimeout(Number(seconds) * 1000);
  console.log(JSON.stringify(await page.evaluate(() => {
    const { lastDrawAt, ...stats } = window.previewStats;
    return { ...stats, sinceLastDrawMs: lastDrawAt === undefined ? null : Math.round(performance.now() - lastDrawAt) };
  })));
} finally {
  await browser.close();
}
