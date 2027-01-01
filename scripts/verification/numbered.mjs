import { execFileSync } from 'node:child_process';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';

const FIXTURE_RELATIVE = 'studio/renders/year-dump-grid-y8N4qA/standard-v1';
const DEFAULT_COUNT = 15;
const MIN_COUNT = 6;

function evenlySpaced(items, count) {
  if (count === items.length) return [...items];
  return Array.from({ length: count }, (_, i) => items[Math.floor((i + 0.5) * items.length / count)]);
}

export async function loadNumberedMedia(worktreeRoot, templateId, requestedCount) {
  const commonDir = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    cwd: worktreeRoot,
    encoding: 'utf8',
  }).trim();
  const mainRoot = dirname(commonDir);
  const fixtureRoot = resolve(mainRoot, FIXTURE_RELATIVE);
  const orderPath = join(fixtureRoot, 'order.txt');
  const list = (await readFile(orderPath, 'utf8')).split(/\r?\n/u).map(line => line.trim()).filter(Boolean);
  const entries = list.map((name, index) => ({
    index,
    name,
    path: join(fixtureRoot, name),
    kind: ['.mp4', '.mov', '.webm', '.m4v'].includes(extname(name).toLowerCase()) ? 'video' : 'photo',
  }));

  if (!entries.length) throw new Error(`No numbered fixture entries in ${orderPath}`);
  const count = requestedCount ?? (templateId === 'year-dump' ? 111 : DEFAULT_COUNT);
  if (!Number.isInteger(count) || count < MIN_COUNT || count > entries.length) {
    throw new Error(`--numbered count must be from ${MIN_COUNT} to ${entries.length}.`);
  }

  const photos = entries.filter(entry => entry.kind === 'photo');
  const videos = entries.filter(entry => entry.kind === 'video');
  const videoCount = Math.min(videos.length, count - 1, Math.max(1, Math.round(count * videos.length / entries.length)));
  const photoCount = count - videoCount;
  const selected = [
    ...evenlySpaced(photos, photoCount),
    ...evenlySpaced(videos, videoCount),
  ].sort((a, b) => a.index - b.index);

  if (selected.length !== count || (selected.length > 1 && !selected.some(item => item.kind === 'video'))) {
    throw new Error('Could not select a mixed photo and video fixture.');
  }
  for (const entry of selected) {
    if (isAbsolute(entry.name) || relative(fixtureRoot, entry.path).startsWith('..')) {
      throw new Error(`Fixture entry is outside its folder: ${entry.name}`);
    }
    await access(entry.path);
  }

  return { entries: selected };
}

function addSample(samples, frame, label, totalFrames) {
  const bounded = Math.max(0, Math.min(totalFrames - 1, frame));
  const sample = samples.get(bounded) ?? { frame: bounded, labels: [] };
  if (!sample.labels.includes(label)) sample.labels.push(label);
  samples.set(bounded, sample);
}

async function previewSamples(page, entries, templateId, totalFrames, outputDir) {
  const samples = new Map();
  addSample(samples, 0, 'first', totalFrames);
  addSample(samples, totalFrames - 1, 'last', totalFrames);
  for (const frame of evenlySpaced(Array.from({ length: totalFrames }, (_, index) => index), Math.min(12, totalFrames))) {
    addSample(samples, frame, 'evenly spaced', totalFrames);
  }

  if (templateId === 'to-the-moon' && totalFrames > 513) {
    for (const cut of [470, 513, 1270, totalFrames - 43]) {
      if (cut >= totalFrames) continue;
      for (const offset of [-1, 0, 1]) addSample(samples, cut + offset, 'moon extension cue', totalFrames);
    }
  }

  if (templateId === 'year-dump') {
    // Frame numbers for the original 30 fps cut, from standard-v1/README.md.
    const cuts = [632, 647, 662, 737, 768, 843, 858, 873, 888, 903, 918, 924, 933];
    for (const cut of cuts) {
      for (const [offset, label] of [[-1, 'before cut'], [0, 'cut'], [1, 'after cut'], [2, 'after cut +2']]) {
        addSample(samples, cut + offset, `standard-v1 ${label} ${cut}`, totalFrames);
      }
    }
  }

  if (templateId === 'retro-play' || templateId === 'cinema') {
    for (const cut of templateId === 'retro-play' ? [70, 228] : [70, 138]) {
      for (const offset of [-1, 0, 1]) addSample(samples, cut + offset, 'opening transition', totalFrames);
    }
  }

  if (templateId === 'cinema-memories') {
    addSample(samples, 33, 'opening N', totalFrames);
    addSample(samples, 347, 'second shot, transparent corner mark', totalFrames);
    for (const cut of [70, 137, 292, 341]) {
      for (const offset of [-1, 0, 1]) addSample(samples, cut + offset, 'opening or player transition', totalFrames);
    }
  }

  if (templateId === 'photo-dump' && totalFrames === 1890) {
    // Cover, collage, first downbeat, strips, windows, grids and closing film roll.
    for (const cut of [3, 125, 186, 204, 220, 286, 320, 353, 387, 555, 620, 687, 770, 787, 803, 936, 1036, 1037, 1378, 1472, 1481, 1599, 1733, 1857]) {
      for (const offset of [-1, 0]) addSample(samples, cut + offset, `photo-dump cue ${cut}`, totalFrames);
    }
  }

  if (templateId === 'vlog-three') {
    for (const cut of [13, 31, 48, 66, 84, 102, 120, 137, 156, 191, 225, 226, 261]) {
      for (const offset of [-1, 0]) addSample(samples, cut + offset, `opening/flash cue ${cut}`, totalFrames);
    }
  }

  if (templateId === 'vlog-two') {
    for (const cut of [6, 15, 25, 34, 43, 53]) {
      for (const offset of [-1, 0]) addSample(samples, cut + offset, `opening cue ${cut}`, totalFrames);
    }
  }

  const videoIndices = entries.flatMap((entry, slot) => entry.kind === 'video' ? [slot] : []);
  await page.locator('button[aria-pressed]').filter({ hasText: /^(素材|照片網格|素材網格)$/ }).click();
  const pause = page.getByRole('button', { name: '播放／暫停', exact: true })
    .filter({ has: page.locator('span[aria-hidden="true"]') });
  if (await pause.isVisible()) await pause.click();
  const toggle = page.getByRole('button', { name: '時間軸', exact: true });
  if (await toggle.isVisible()) await toggle.click();
  await page.getByTestId('rendered-timeline').waitFor();
  const spans = await page.getByTestId('rendered-timeline').locator('[data-photo-index][data-start-frame][data-end-frame]').evaluateAll(nodes =>
    nodes.map(node => ({
      index: Number(node.getAttribute('data-photo-index')),
      start: Number(node.getAttribute('data-start-frame')),
      end: Number(node.getAttribute('data-end-frame')),
    })),
  );
  for (const index of videoIndices) {
    const activeSpans = spans.filter(span => span.index === index && span.end - span.start >= 3);
    if (!activeSpans.length) continue;
    const longest = activeSpans.sort((a, b) => b.end - b.start - (a.end - a.start))[0];
    for (const fraction of [0.25, 0.5, 0.75]) {
      addSample(samples, Math.round(longest.start + (longest.end - longest.start - 1) * fraction),
        `video input ${index + 1} at ${Math.round(fraction * 100)}%`, totalFrames);
    }
  }

  const sequence = [...samples.values()].sort((a, b) => a.frame - b.frame);
  const scrubber = page.getByLabel('時間軸定位', { exact: true });
  await scrubber.waitFor();
  await mkdir(join(outputDir, 'preview'), { recursive: true });
  const canvas = page.getByTestId('preview-canvas');
  for (const [order, sample] of sequence.entries()) {
    await scrubber.evaluate((input, frame) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(frame));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, sample.frame);
    await page.waitForFunction(frame => document.querySelector('[data-testid="preview-canvas"]')?.getAttribute('data-frame') === String(frame),
      sample.frame, { timeout: 20_000 });
    sample.active = await page.getByTestId('rendered-timeline')
      .locator(`[data-photo-index][data-start-frame][data-end-frame]`)
      .evaluateAll((nodes, frame) => nodes.filter(node =>
        Number(node.getAttribute('data-start-frame')) <= frame && Number(node.getAttribute('data-end-frame')) > frame,
      ).map(node => Number(node.getAttribute('data-photo-index')) + 1), sample.frame);
    sample.preview = `preview/frame-${String(order + 1).padStart(3, '0')}-${sample.frame}.jpg`;
    const jpeg = await canvas.evaluate(node => node.toDataURL('image/jpeg', 0.94).split(',')[1]);
    await writeFile(join(outputDir, sample.preview), Buffer.from(jpeg, 'base64'));
  }
  return sequence;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/gu, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]);
}

export async function captureNumberedPreview({ page, entries, templateId, outputDir, totalFrames }) {
  await mkdir(outputDir, { recursive: true });
  const order = entries.map((entry, slot) => `${slot + 1}\t${entry.index + 1}\t${entry.kind}\t${entry.name}`).join('\n') + '\n';
  await writeFile(join(outputDir, 'input-order.tsv'), `slot\tfixture index\tkind\tfile\n${order}`, 'utf8');

  return previewSamples(page, entries, templateId, totalFrames, outputDir);
}

export async function writeNumberedEvidence({ samples, entries, templateId, outputDir, videoPath, totalFrames }) {
  const select = samples.map(sample => `eq(n\\,${sample.frame})`).join('+');
  const exportPattern = join(outputDir, 'export', 'frame-%03d.jpg');
  await mkdir(dirname(exportPattern), { recursive: true });
  execFileSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-i', videoPath,
    '-vf', `select=${select},scale=320:-2:flags=lanczos`,
    '-fps_mode', 'vfr', '-q:v', '4', exportPattern,
  ]);
  for (const [orderIndex, sample] of samples.entries()) {
    sample.export = `export/frame-${String(orderIndex + 1).padStart(3, '0')}.jpg`;
    sample.comparison = `comparison/frame-${String(orderIndex + 1).padStart(3, '0')}.jpg`;
    const outputPath = join(outputDir, sample.export);
    const previewPath = join(outputDir, sample.preview);
    const comparisonPath = join(outputDir, sample.comparison);
    await mkdir(dirname(comparisonPath), { recursive: true });
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-i', previewPath, '-i', outputPath,
      '-filter_complex', '[0:v]scale=320:-2:flags=lanczos,setsar=1[left];[1:v]setsar=1[right];[left][right]hstack=inputs=2',
      '-frames:v', '1', '-q:v', '4', comparisonPath,
    ]);
  }

  const report = {
    templateId,
    fixture: FIXTURE_RELATIVE,
    requestedMedia: entries.length,
    photos: entries.filter(entry => entry.kind === 'photo').length,
    videos: entries.filter(entry => entry.kind === 'video').length,
    durationFrames: totalFrames,
    durationSeconds: totalFrames / 30,
    sourceOrderFile: 'input-order.tsv',
    samples: samples.map(sample => ({
      frame: sample.frame,
      timeSeconds: sample.frame / 30,
      labels: sample.labels,
      activeInputSlots: sample.active,
      preview: sample.preview,
      export: sample.export,
      comparison: sample.comparison,
    })),
  };
  await writeFile(join(outputDir, 'report.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
  await writeReportPage(report, outputDir);
  return report;
}

export async function writeReportPage(report, outputDir) {
  const { templateId } = report;
  const rows = report.samples.map(sample => `<tr><td>${sample.frame}</td><td>${sample.timeSeconds.toFixed(3)}</td><td>${escapeHtml(sample.labels.join(', '))}</td><td>${escapeHtml((sample.activeInputSlots ?? []).join(', '))}</td><td><a href="${sample.comparison}"><img loading="lazy" width="640" src="${sample.comparison}" alt="Preview left, MP4 export right at frame ${sample.frame}"></a></td></tr>`).join('\n');
  const html = `<!doctype html><html lang="zh-Hant"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>編號素材對照 · ${escapeHtml(templateId)}</title>
<style>body{font:15px/1.5 system-ui;margin:24px auto;padding:0 16px;max-width:1100px;color:#222}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:7px;text-align:left;vertical-align:top}
img{max-width:100%;height:auto;display:block}th{position:sticky;top:0;background:#eee}
@media(max-width:680px){td,th{padding:4px;font-size:12px}td:nth-child(3),th:nth-child(3){display:none}}</style>
<h1>${escapeHtml(templateId)} · 編號素材對照</h1>
<p>${report.photos} 張照片、${report.videos} 支影片，成片 ${report.durationSeconds.toFixed(3)} 秒。左側是預覽，右側是 MP4 同一幀。點圖片放大檢查。</p>
<p>格位從 1 起算，圖中數字是底版的原始編號。請參閱 <a href="input-order.tsv">素材順序表</a> 和 <a href="report.json">抽幀紀錄</a>。</p>
<table><thead><tr><th>幀</th><th>秒</th><th>檢查點</th><th>格位</th><th>預覽 ／ 匯出</th></tr></thead><tbody>${rows}</tbody></table></html>`;
  await writeFile(join(outputDir, 'report.html'), html, 'utf8');
}
