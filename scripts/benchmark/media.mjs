import { localAppUrl } from './local-url.mjs';
import { chromium, webkit } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mediaLimit } from '../../src/core/timeline.ts';
import { enterQueue } from '../verification/queue.mjs';

const project = fileURLToPath(new URL('../../', import.meta.url));
const args = process.argv.slice(2);
const options = new Map();
const media = [];
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg.startsWith('--')) {
    const name = arg.slice(2);
    if (['export', 'mute', 'synthetic'].includes(name)) options.set(name, true);
    else {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new Error(`Missing value for --${name}`);
      options.set(name, value);
    }
  } else media.push(resolve(arg));
}

const baseUrl = localAppUrl(options.get('url'));
const template = options.get('template') ?? 'camera-roll';
const browserName = options.get('browser') ?? 'chromium';
const length = options.get('length') ?? 'original';
const quality = options.get('quality') ?? '720';
const synthetic = options.has('synthetic');
const count = Number(options.get('count') ?? (synthetic ? 12 : 0));
if (!/^[a-z][a-z0-9-]*$/u.test(template)) throw new Error('Invalid template ID');
if (!['chromium', 'webkit'].includes(browserName)) throw new Error('--browser must be chromium or webkit');
if (!['original', '30', '45', '60', 'follow'].includes(length)) throw new Error('Invalid --length');
if (!['720', '1080', '2160'].includes(quality)) throw new Error('Invalid --quality');

if (!media.length && !synthetic) {
  media.push(...[1, 2, 5, 6, 8, 9, 10, 11, 12].map((n) =>
    join(project, 'public/samples', `${String(n).padStart(2, '0')}.webp`)));
}
const limit = mediaLimit(template);
if (count && !synthetic) {
  if (count < 6 || count > limit) throw new Error(`--count must be 6 to ${limit}`);
  const source = [...media];
  media.length = 0;
  for (let i = 0; i < count; i++) media.push(source[i % source.length]);
}
if (synthetic ? (count < 6 || count > limit || media.length > 0) : (media.length < 6 || media.length > limit)) {
  throw new Error(`Pass 6 to ${limit} files, or use --synthetic with --count 6..${limit}`);
}
const fileStats = synthetic ? [] : await Promise.all(media.map((file) => stat(file)));

await enterQueue('media-benchmark', { kind: 'solo' });
const runId = new Date().toISOString().replaceAll(':', '-');
const outputDir = resolve(options.get('output') ?? join(project, 'work', 'benchmarks', runId));
await mkdir(outputDir, { recursive: true });
const browserType = browserName === 'webkit' ? webkit : chromium;
const browser = await browserType.launch();
const errors = [];
const report = {
  runId,
  url: baseUrl,
  template,
  browser: browserName,
  length,
  quality: Number(quality),
  mediaCount: synthetic ? count : media.length,
  mediaBytes: fileStats.reduce((sum, item) => sum + item.size, 0),
  mute: options.has('mute'),
  startedAt: new Date().toISOString(),
};

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(30_000);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text().slice(0, 240));
  });
  await page.addInitScript(() => {
    window.__mediaBenchmark = { startedAt: undefined, usableMs: undefined, completeMs: undefined, firstDrawMs: undefined };
    window.__reelsOnBeatBenchmarkHook = (measurement) => { window.__mediaBenchmark.export = measurement; };
    document.addEventListener('change', (event) => {
      if (event.target instanceof HTMLInputElement && event.target.type === 'file') {
        window.__mediaBenchmark.startedAt = performance.now();
      }
    }, true);
    const observer = new MutationObserver((records) => {
      const state = document.querySelector('main')?.dataset.importState;
      const benchmark = window.__mediaBenchmark;
      if (benchmark.startedAt === undefined) return;
      if (state === 'usable' && benchmark.usableMs === undefined) benchmark.usableMs = performance.now() - benchmark.startedAt;
      if (state === 'completed' && benchmark.completeMs === undefined) benchmark.completeMs = performance.now() - benchmark.startedAt;
      for (const record of records) {
        if (record.attributeName === 'data-frame' && record.target instanceof HTMLCanvasElement &&
          record.target.dataset.testid === 'preview-canvas' && benchmark.firstDrawMs === undefined) {
          benchmark.firstDrawMs = performance.now() - benchmark.startedAt;
        }
      }
    });
    observer.observe(document, { subtree: true, attributes: true, attributeFilter: ['data-import-state', 'data-frame'] });
  });
  await page.goto(baseUrl, { waitUntil: 'networkidle' });
  let uploadFiles = media;
  if (synthetic) {
    const encoded = await page.evaluate(() => {
      const specs = [
        [4032, 3024, '#b03a2e'], [3024, 4032, '#1f618d'], [1200, 1200, '#1e8449'],
        [1920, 1080, '#7d3c98'], [1080, 1920, '#b9770e'], [2000, 1500, '#117a65'],
      ];
      return specs.map(([width, height, color], i) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('Canvas could not be created for benchmark fixtures');
        context.fillStyle = color;
        context.fillRect(0, 0, width, height);
        context.fillStyle = '#fff';
        context.font = `700 ${Math.min(width, height) / 3}px sans-serif`;
        context.textAlign = 'center';
        context.textBaseline = 'middle';
        context.fillText(String(i + 1), width / 2, height / 2);
        const data = canvas.toDataURL('image/jpeg', 0.9).split(',')[1];
        canvas.width = canvas.height = 0;
        return data;
      });
    });
    const sources = encoded.map((data, i) => ({
      name: `benchmark-${i + 1}.jpg`,
      mimeType: 'image/jpeg',
      buffer: Buffer.from(data, 'base64'),
    }));
    uploadFiles = Array.from({ length: count }, (_, index) => ({
      ...sources[index % sources.length],
      name: `benchmark-${index + 1}.jpg`,
    }));
    report.mediaBytes = uploadFiles.reduce((sum, file) => sum + file.buffer.length, 0);
    report.fixture = 'synthetic-4k';
  }
  const card = page.locator(`[data-testid="template-card"][data-id="${template}"]`);
  await card.getByRole('button').first().click();
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('dialog').getByRole('button', { name: /選(?:照片|素材)/ }).click();
  const fileChooser = await picker;
  localAppUrl(page.url());
  await fileChooser.setFiles(uploadFiles);
  await page.waitForFunction(() => window.__mediaBenchmark?.completeMs !== undefined, undefined, { timeout: 180_000 });
  report.import = await page.evaluate(() => {
    const stats = window.__mediaBenchmark;
    return {
      firstUsableMs: stats.usableMs ?? null,
      firstPreviewFrameMs: stats.firstDrawMs ?? null,
      completeMs: stats.completeMs,
    };
  });
  report.actualMediaCount = await page.evaluate(() => {
    const text = Array.from(document.querySelectorAll('button[aria-label="照片"]'))
      .map((button) => button.textContent ?? '')
      .find((value) => /\d+\s*個素材/u.test(value));
    const match = text?.match(/(\d+)\s*個素材/u);
    return match ? Number(match[1]) : null;
  });
  await page.locator(`[data-testid="preview-canvas"][data-template="${template}"]`).waitFor();

  if (options.has('export')) {
    const settings = page.getByRole('button', { name: '模板與配樂', exact: true });
    if (await settings.isVisible()) await settings.click();
    const mode = length === 'original' ? '原版' : length === 'follow' ? '跟拍' : `${length} 秒`;
    const modeButton = page.getByRole('button', { name: mode, exact: true });
    if (await modeButton.isVisible()) await modeButton.click();
    const frames = Number(await page.getByTestId('cut-length').getAttribute('data-frames'));
    if (!frames || (Number(length) && frames !== Number(length) * 30)) {
      throw Error(`Requested ${length}, current cut has ${frames} frames`);
    }
    if (options.has('mute')) {
      const mute = page.getByRole('button', { name: '配樂：開', exact: true });
      if (await mute.count()) await mute.click();
    }
    await page.getByRole('combobox', { name: '匯出畫質' }).selectOption(quality);
    const exportStartedAt = performance.now();
    const make = page.getByRole('button', { name: '製作影片', exact: true });
    if (!await make.isVisible()) throw Error('Check the template minimum and selected media count before exporting.');
    await make.click();
    const link = page.getByRole('link', { name: '下載影片檔' });
    await link.waitFor({ timeout: 300_000 });
    report.exportWallMs = Math.round(performance.now() - exportStartedAt);
    report.exportStages = await page.evaluate(() => window.__mediaBenchmark.export ?? null);
    const downloading = page.waitForEvent('download');
    await link.click();
    const download = await downloading;
    const output = join(outputDir, `${template}-${length}-${quality}.mp4`);
    await download.saveAs(output);
    const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height,duration,nb_frames', '-of', 'json', output], { encoding: 'utf8' }));
    const video = info.streams.find(track => track.codec_name === 'h264');
    if (Number(video?.nb_frames) !== frames || (report.mute && info.streams.some(track => track.codec_name === 'aac'))) {
      throw Error('Exported tracks do not match the editor.');
    }
    report.output = { path: output, bytes: (await stat(output)).size, streams: info.streams };
  }
  report.errors = errors;
  report.finishedAt = new Date().toISOString();
  const reportPath = join(outputDir, 'report.json');
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n');
  if (report.actualMediaCount !== report.mediaCount) {
    throw new Error(`Requested ${report.mediaCount} media files, but the editor shows ${report.actualMediaCount ?? 'no count'}`);
  }
  process.stdout.write(`${reportPath}\n${JSON.stringify(report, null, 2)}\n`);
} finally {
  await browser.close();
}
