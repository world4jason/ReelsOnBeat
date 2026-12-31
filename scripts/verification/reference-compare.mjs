import { execFileSync } from 'node:child_process';
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { assertStudioIdentity, root, studioUrl } from '../workspace/config.mjs';
import { loadNumberedMedia } from './numbered.mjs';

const mainRoot = dirname(execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
  cwd: root, encoding: 'utf8',
}).trim());
const referencesRoot = join(mainRoot, 'studio/references');
const fixtureRoot = join(mainRoot, 'studio/renders/year-dump-grid-y8N4qA/standard-v1');
const outputRoot = resolve(root, 'work/reference-review');
const scriptArgs = process.argv.slice(2);
const onlyArg = scriptArgs.find(arg => arg.startsWith('--only='))?.slice('--only='.length);
const limitArg = scriptArgs.find(arg => arg.startsWith('--limit='))?.slice('--limit='.length);
const inventoryOnly = scriptArgs.includes('--inventory-only');
const only = onlyArg ? new Set(onlyArg.split(',').filter(Boolean)) : null;
const limit = limitArg === undefined ? Infinity : Number(limitArg);
const overrideArg = scriptArgs.find(arg => arg.startsWith('--count-overrides='))?.slice('--count-overrides='.length);
const countOverrides = new Map((overrideArg ?? '').split(',').filter(Boolean).map(part => {
  const [id, rawCount] = part.split(':');
  const count = Number(rawCount);
  if (!id || !Number.isInteger(count) || count < 6) throw Error(`Invalid count override: ${part}`);
  return [id, count];
}));
const resume = scriptArgs.includes('--resume');

if (!Number.isFinite(limit) && limit !== Infinity) throw Error('--limit must be a positive integer.');
if (limit < 1 || !Number.isInteger(limit) && limit !== Infinity) throw Error('--limit must be a positive integer.');

async function projectTemplateInfo() {
  const localMeta = await readFile(join(root, 'src/templates/local/catalog.json'), 'utf8');
  const idSource = await readFile(join(root, 'src/core/template-ids.ts'), 'utf8');
  const namesSource = await readFile(join(root, 'src/core/local-names.ts'), 'utf8');
  const registrySource = await readFile(join(root, 'src/templates/registry.ts'), 'utf8');
  const localNames = Object.fromEntries([...namesSource.matchAll(/["']([a-z][a-z0-9-]*)["']\s*:\s*["']([^"']+)["']/gu)].map(match => [match[1], match[2]]));
  const names = { ...localNames, ...JSON.parse(localMeta) };
  const ids = new Set([...Object.keys(names), ...[...idSource.matchAll(/["']([a-z][a-z0-9-]*)["']/gu)].map(match => match[1])]);
  const localIds = new Set(Object.keys(JSON.parse(localMeta)));
  const dirs = await readdir(join(root, 'src/templates/local'), { withFileTypes: true });
  for (const dir of dirs.filter(item => item.isDirectory())) {
    try {
      const manifest = JSON.parse(await readFile(join(root, 'src/templates/local', dir.name, 'manifest.json'), 'utf8'));
      if (manifest.id) {
        ids.add(manifest.id);
        localIds.add(manifest.id);
        names[manifest.id] = manifest.name ?? names[manifest.id] ?? manifest.id;
      }
    } catch { /* Legacy-only directory. */ }
  }
  const offeredBlock = registrySource.match(/export const offered:[\s\S]*?= \[([\s\S]*?)\];/u)?.[1] ?? '';
  const offeredIds = new Set([
    ...localIds,
    ...[...offeredBlock.matchAll(/\b([a-z][a-z0-9-]*)\b/gu)].map(match => match[1]).filter(id => ids.has(id)),
  ]);
  return [...ids].sort().map(id => ({ id, name: names[id] ?? id, uiReachable: offeredIds.has(id) }));
}

async function templateCounts(ids) {
  const entry = `import { minimumMedia, sourceMediaCount } from ${JSON.stringify(join(root, 'src/templates/media-requirements.ts'))};\nexport { minimumMedia, sourceMediaCount };`;
  const result = await build({
    stdin: { contents: entry, resolveDir: root, sourcefile: 'reference-media-counts.ts', loader: 'ts' },
    bundle: true, platform: 'node', format: 'esm', write: false, target: 'node22',
  });
  const mediaRuntime = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);
  return Object.fromEntries(ids.map(id => [id, {
    sourceCount: mediaRuntime.sourceMediaCount(id),
    minimum: mediaRuntime.minimumMedia(id),
  }]));
}

async function collectInventory() {
  const templateItems = await projectTemplateInfo();
  const templateIds = templateItems.map(item => item.id);
  const templateSet = new Set(templateIds);
  const sourceDirs = (await readdir(referencesRoot, { withFileTypes: true })).filter(entry => entry.isDirectory());
  const records = [];
  for (const dir of sourceDirs) {
    const path = join(referencesRoot, dir.name, 'source.json');
    let source;
    try { source = JSON.parse(await readFile(path, 'utf8')); }
    catch { continue; }
    let sourceExists = false;
    try { await access(source.sourcePath); sourceExists = true; }
    catch { /* Source stays private in the user's local library; report missing. */ }
    const framesDir = join(referencesRoot, dir.name, 'frames');
    let frameSamples = [];
    try {
      frameSamples = (await readdir(framesDir)).map(name => {
        const match = name.match(/^frame-(\d+)-([\d.]+)s\.png$/u);
        return match ? { name, index: Number(match[1]), seconds: Number(match[2]), path: join(framesDir, name) } : null;
      }).filter(Boolean).sort((a, b) => a.index - b.index);
    } catch { /* No extracted samples for this source. */ }
    records.push({
      id: dir.name,
      matchedTemplate: templateSet.has(dir.name),
      sourcePath: source.sourcePath,
      sourceExists,
      sourceFile: source.sourceFile,
      durationSeconds: source.durationSeconds,
      orientation: source.orientation,
      sceneCutsSeconds: source.sceneCutsSeconds ?? [],
      sceneCount: source.sceneCount,
      frameSamples,
      sourceJson: path,
      contactSheets: source.contactSheets ?? (source.contactSheet ? [source.contactSheet] : []),
    });
  }
  const countById = await templateCounts(templateIds);
  const fixtureCount = (await readFile(join(fixtureRoot, 'order.txt'), 'utf8')).split(/\r?\n/u).filter(Boolean).length;
  const unmatchedReferences = records.filter(item => !item.matchedTemplate).map(item => item.id);
  const templates = templateIds.map(id => {
    const reference = records.find(item => item.id === id) ?? null;
    const count = countById[id];
    return {
      id,
      name: templateItems.find(item => item.id === id)?.name ?? id,
      uiReachable: templateItems.find(item => item.id === id)?.uiReachable ?? false,
      ...count,
      comparisonInputCount: id === 'year-dump' ? fixtureCount : count.sourceCount ?? count.minimum,
      inputCountBasis: id === 'year-dump' ? '完整 standard-v1 編號混合素材' : count.sourceCount === undefined ? '模板最低需求' : 'verified source slot count',
      reference,
    };
  });
  return { templateCount: templateIds.length, referenceCount: records.length, templates, references: records, unmatchedReferences };
}

function fileLabel(path) { return path ? path.split('/').at(-1) : ''; }
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/gu, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

async function exportReferenceFrame(sourcePath, seconds, targetPath) {
  execFileSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y', '-ss', String(Math.max(0, seconds)), '-i', sourcePath,
    '-frames:v', '1', '-vf', 'scale=480:-2:flags=lanczos', '-q:v', '3', targetPath,
  ]);
}

async function captureCanvasFrame(page, scrubber, canvas, frame, targetPath) {
  await scrubber.evaluate((input, currentFrame) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(currentFrame));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, frame);
  await page.waitForFunction(currentFrame => document.querySelector('[data-testid="preview-canvas"]')?.getAttribute('data-frame') === String(currentFrame), frame);
  const data = await canvas.evaluate(node => node.toDataURL('image/jpeg', 0.94).split(',')[1]);
  await writeFile(targetPath, Buffer.from(data, 'base64'));
}

function sourceCheckpoints(source, templateDurationSeconds) {
  if (!source.sourceExists && source.frameSamples?.length) {
    return [
      ...source.frameSamples.map(frame => ({ label: `留存原片影格 ${String(frame.index).padStart(3, '0')}`, seconds: frame.seconds, savedFrame: frame.path })),
      { label: '模板尾段（最晚留存原片影格）', seconds: source.frameSamples.at(-1).seconds, savedFrame: source.frameSamples.at(-1).path, templateSeconds: Math.max(0, templateDurationSeconds - 0.25) },
    ];
  }
  const last = Math.max(0, source.durationSeconds - 0.25);
  const cuts = source.sceneCutsSeconds.filter(time => time > 0.1 && time < last);
  const picks = [
    { label: '首段', seconds: 0 },
    { label: '中段', seconds: Math.round(source.durationSeconds * 0.5 * 1000) / 1000 },
    { label: '尾段', seconds: Math.round(last * 1000) / 1000 },
  ];
  for (const [index, seconds] of cuts.entries()) {
    picks.push({ label: `切點 ${index + 1}/${cuts.length}`, seconds: Math.round(seconds * 1000) / 1000, cut: true });
  }
  picks.push({ label: '模板尾段（原片末格對照）', seconds: Math.round(last * 1000) / 1000, templateSeconds: Math.max(0, templateDurationSeconds - 0.25) });
  return picks.filter((item, index) => picks.findIndex(candidate => candidate.seconds === item.seconds && (candidate.templateSeconds ?? candidate.seconds) === (item.templateSeconds ?? item.seconds)) === index);
}

async function compareOne(browser, template, source) {
  const slug = template.id;
  const targetDir = join(outputRoot, slug);
  const frameDir = join(targetDir, 'frames');
  await mkdir(frameDir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 430, height: 880 } });
  page.setDefaultTimeout(30_000);
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  try {
    await page.goto(studioUrl() + '/zh-tw');
    const card = page.locator(`[data-testid="template-card"][data-id="${slug}"]`);
    if (!(await card.count())) throw Error('模板沒有出現在首頁選單');
    const capacity = template.comparisonInputCount ?? template.sourceCount ?? template.minimum;
    const fixture = await loadNumberedMedia(root, slug, capacity);
    await card.getByRole('button').first().click();
    const dialog = page.getByRole('dialog');
    const fileChooser = page.waitForEvent('filechooser');
    await dialog.getByRole('button', { name: /模板選(?:照片|素材)/u }).click();
    await (await fileChooser).setFiles(fixture.entries.map(entry => entry.path));
    await page.locator(`[data-testid="preview-canvas"][data-template="${slug}"]`).waitFor({ timeout: 120_000 });
    await page.locator('main[data-import-state="completed"]').waitFor({ state: 'attached', timeout: 120_000 });
    const settings = page.getByRole('button', { name: '模板與配樂', exact: true });
    if (await settings.isVisible()) await settings.click();
    const originalOption = page.getByRole('button', { name: '原版', exact: true });
    if (await originalOption.isVisible()) await originalOption.click();
    const canvas = page.getByTestId('preview-canvas');
    const frameCount = Number(await page.getByTestId('cut-length').getAttribute('data-frames'));
    if (!frameCount) throw Error('編輯器沒有回報可用片長');
    const stage = await canvas.evaluate(node => ({ width: node.width, height: node.height }));
    const orientation = stage.width > stage.height ? 'landscape' : stage.height > stage.width ? 'portrait' : 'square';
    await page.locator('button[aria-pressed]').filter({ hasText: /^(?:照片網格|素材網格|素材)$/ }).click();
    const timelineButton = page.getByRole('button', { name: '時間軸', exact: true });
    if (await timelineButton.isVisible()) await timelineButton.click();
    await page.getByTestId('rendered-timeline').waitFor();
    const spans = await page.getByTestId('rendered-timeline')
      .locator('[data-photo-index][data-start-frame][data-end-frame]')
      .evaluateAll(nodes => nodes.map(node => ({
        input: Number(node.getAttribute('data-photo-index')) + 1,
        start: Number(node.getAttribute('data-start-frame')),
        end: Number(node.getAttribute('data-end-frame')),
      })));
    const scrubber = page.getByLabel('時間軸定位', { exact: true });
    await scrubber.waitFor();
    const checkpoints = sourceCheckpoints(source, frameCount / 30);
    const screenshots = [];
    for (const [index, checkpoint] of checkpoints.entries()) {
      const sourceFrame = `frames/${String(index + 1).padStart(2, '0')}-source.jpg`;
      const appFrame = `frames/${String(index + 1).padStart(2, '0')}-template.jpg`;
      if (checkpoint.savedFrame) {
        execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', checkpoint.savedFrame, '-frames:v', '1', '-vf', 'scale=480:-2:flags=lanczos', '-q:v', '3', join(targetDir, sourceFrame)]);
      } else {
        await exportReferenceFrame(source.sourcePath, checkpoint.seconds, join(targetDir, sourceFrame));
      }
      const templateSeconds = checkpoint.templateSeconds ?? checkpoint.seconds;
      const appFrameNumber = Math.round(templateSeconds * 30);
      if (appFrameNumber < frameCount) {
        await captureCanvasFrame(page, scrubber, canvas, appFrameNumber, join(targetDir, appFrame));
      }
      screenshots.push({
        label: checkpoint.label,
        seconds: checkpoint.seconds,
        templateSeconds,
        cut: !!checkpoint.cut,
        source: sourceFrame,
        template: appFrameNumber < frameCount ? appFrame : null,
        templateFrame: appFrameNumber < frameCount ? appFrameNumber : null,
      });
    }
    const templateSeconds = frameCount / 30;
    const sourceCuts = source.sceneCutsSeconds;
    const templateCuts = [...new Set(spans.map(span => span.start).filter(frame => frame > 0))].map(frame => frame / 30);
    const drift = sourceCuts.map(seconds => {
      if (!templateCuts.length) return { sourceSeconds: seconds, nearestTemplateSeconds: null, driftSeconds: null };
      const nearest = templateCuts.reduce((best, point) => Math.abs(point - seconds) < Math.abs(best - seconds) ? point : best, templateCuts[0]);
      return { sourceSeconds: seconds, nearestTemplateSeconds: Number(nearest.toFixed(3)), driftSeconds: Number((nearest - seconds).toFixed(3)) };
    });
    const largeDrifts = drift.filter(item => item.driftSeconds !== null && Math.abs(item.driftSeconds) >= 0.25);
    const timelineSlots = spans.map(span => ({
      input: span.input,
      kind: fixture.entries[span.input - 1]?.kind ?? 'unknown',
      startFrame: span.start,
      endFrame: span.end,
      durationFrames: span.end - span.start,
      durationSeconds: Number(((span.end - span.start) / 30).toFixed(3)),
    }));
    const ultraShortSlots = timelineSlots.filter(span => span.durationFrames >= 1 && span.durationFrames <= 5);
    const ultraShortPhotoSlots = ultraShortSlots.filter(span => span.kind === 'photo');
    const shortPhotoChecks = [];
    for (const slot of ultraShortPhotoSlots) {
      const sampleFrames = [...new Set([slot.startFrame, slot.endFrame - 1])];
      for (const [index, frame] of sampleFrames.entries()) {
        const path = `frames/short-photo-${String(slot.input).padStart(3, '0')}-${index === 0 ? 'start' : 'end'}.jpg`;
        await captureCanvasFrame(page, scrubber, canvas, frame, join(targetDir, path));
        const seconds = frame / 30;
        let referenceImage = null;
        let referenceSeconds = null;
        if (source.sourceExists && seconds < source.durationSeconds) {
          referenceImage = `frames/short-photo-${String(slot.input).padStart(3, '0')}-${index === 0 ? 'start' : 'end'}-source.jpg`;
          await exportReferenceFrame(source.sourcePath, seconds, join(targetDir, referenceImage));
          referenceSeconds = seconds;
        } else if (source.frameSamples?.length) {
          const nearest = source.frameSamples.reduce((best, sample) => Math.abs(sample.seconds - seconds) < Math.abs(best.seconds - seconds) ? sample : best, source.frameSamples[0]);
          referenceImage = `frames/short-photo-${String(slot.input).padStart(3, '0')}-${index === 0 ? 'start' : 'end'}-source.jpg`;
          execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', nearest.path, '-frames:v', '1', '-vf', 'scale=480:-2:flags=lanczos', '-q:v', '3', join(targetDir, referenceImage)]);
          referenceSeconds = nearest.seconds;
        }
        shortPhotoChecks.push({ input: slot.input, durationFrames: slot.durationFrames, frame, template: path, reference: referenceImage, referenceSeconds });
      }
    }
    const report = {
      id: slug,
      name: template.name,
      referenceSourceMissing: !source.sourceExists,
      referenceFrameSampleCount: source.frameSamples?.length ?? 0,
      referenceFile: source.sourceFile,
      referencePath: source.sourcePath,
      referenceDurationSeconds: source.durationSeconds,
      templateDurationSeconds: Number(templateSeconds.toFixed(3)),
      durationDeltaSeconds: Number((templateSeconds - source.durationSeconds).toFixed(3)),
      referenceOrientation: source.orientation,
      templateOrientation: orientation,
      orientationMatch: source.orientation === orientation,
      canvas: stage,
      mediaCount: fixture.entries.length,
      inputCountBasis: template.inputCountBasis,
      mediaTypes: {
        photos: fixture.entries.filter(item => item.kind === 'photo').length,
        videos: fixture.entries.filter(item => item.kind === 'video').length,
      },
      sourceCutCount: sourceCuts.length,
      templateBoundaryCount: templateCuts.length,
      timelineSlots,
      ultraShortSlots,
      ultraShortPhotoSlots,
      shortPhotoChecks,
      cutDrift: drift,
      cutDriftsOver250ms: largeDrifts,
      checkpoints: screenshots,
      inputOrder: fixture.entries.map((item, index) => ({ slot: index + 1, fixtureIndex: item.index + 1, kind: item.kind, file: item.name })),
      pageErrors,
      comparisonCaveat: '輸入使用編號混合素材；時間以原片的絕對秒數定位。切點差異用分析資料的自動場景切點對照 app 時間軸素材邊界，供人工檢查，不代表原始剪輯指令。',
    };
    await writeFile(join(targetDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
    await writeFile(join(targetDir, 'input-order.tsv'), `slot\tfixture index\tkind\tfile\n${report.inputOrder.map(item => `${item.slot}\t${item.fixtureIndex}\t${item.kind}\t${item.file}`).join('\n')}\n`);
    await writeFile(join(targetDir, 'report.html'), renderTemplateReport(report));
    return report;
  } finally {
    await page.close();
  }
}

function renderTemplateReport(report) {
  const rows = report.checkpoints.map(item => `<tr><th>${esc(item.label)}<br>原片 ${item.seconds.toFixed(3)} s<br>模板 ${item.templateSeconds.toFixed(3)} s</th><td><a href="${esc(item.source)}"><img src="${esc(item.source)}" alt="原片 ${esc(item.label)}"></a></td><td>${item.template ? `<a href="${esc(item.template)}"><img src="${esc(item.template)}" alt="模板 ${esc(item.label)}"></a>` : '模板片長已結束'}</td></tr>`).join('');
  const delta = `${report.durationDeltaSeconds > 0 ? '+' : ''}${report.durationDeltaSeconds.toFixed(3)} 秒`;
  const driftRows = report.cutDrift.map(item => `<li>原片 ${item.sourceSeconds.toFixed(3)} 秒 → 模板最近邊界 ${item.nearestTemplateSeconds === null ? '無對應邊界' : `${item.nearestTemplateSeconds.toFixed(3)} 秒，差 ${item.driftSeconds > 0 ? '+' : ''}${item.driftSeconds.toFixed(3)} 秒`}${item.driftSeconds !== null && Math.abs(item.driftSeconds) >= 0.25 ? ' <strong>需檢查</strong>' : ''}</li>`).join('');
  const shortPhotoSlots = report.ultraShortPhotoSlots ?? [];
  const shortPhotoChecks = report.shortPhotoChecks ?? [];
  const shortChecks = shortPhotoChecks.map(item => `<figure><figcaption>照片格 ${item.input} · ${item.durationFrames} 幀 · 模板幀 ${item.frame}${item.referenceSeconds === null ? '' : ` · 原片 ${item.referenceSeconds.toFixed(3)} 秒`}</figcaption>${item.reference ? `<img src="${esc(item.reference)}" alt="原片照片格 ${item.input}">` : ''}<img src="${esc(item.template)}" alt="模板照片格 ${item.input}"></figure>`).join('');
  const shortRows = shortPhotoSlots.map(item => `<li>照片輸入格 ${item.input}：${item.durationFrames} 幀（${item.durationSeconds.toFixed(3)} 秒），${item.startFrame}–${item.endFrame} 幀</li>`).join('') + (shortChecks ? `<li>${shortChecks}</li>` : '');
  const shortStatus = report.ultraShortPhotoSlots ? (shortPhotoSlots.length ? `已實測 ${shortPhotoSlots.length} 個 1–5 幀照片格。` : '已實測，沒有 1–5 幀照片格。') : '此筆原版切點已實測；1–5 幀照片格未在這輪擷取。';
  return `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(report.name)} · 原版對照</title><style>body{font:15px/1.5 system-ui;margin:24px auto;padding:0 16px;max-width:1200px;color:#222}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:8px;vertical-align:top;text-align:left}td{width:44%}img{width:100%;height:auto;display:block}th{width:12%}code{overflow-wrap:anywhere}.flag{color:#9a321d;font-weight:700}</style><h1>${esc(report.name)} (${esc(report.id)}) · 原版對照</h1><p>原片 <code>${esc(fileLabel(report.referencePath))}</code>：${report.referenceDurationSeconds.toFixed(3)} 秒，${esc(report.referenceOrientation)}。模板：${report.templateDurationSeconds.toFixed(3)} 秒，${esc(report.templateOrientation)}。片長差 ${esc(delta)}；方向${report.orientationMatch ? '一致' : '<span class="flag">不同</span>'}。</p><p>以 ${report.mediaCount} 個編號混合素材實際進入編輯器（${report.mediaTypes.photos} 照片、${report.mediaTypes.videos} 影片），預覽畫布 ${report.canvas.width}×${report.canvas.height}。輸入數依 ${esc(report.inputCountBasis)}。對照圖在原片絕對時間抽樣，並額外列出模板尾段。</p><table><thead><tr><th>檢查點</th><th>原片</th><th>模板實際預覽</th></tr></thead><tbody>${rows}</tbody></table><h2>原片切點與模板邊界</h2><p>原片自動偵測 ${report.sourceCutCount} 個切點；模板時間軸有 ${report.templateBoundaryCount} 個素材邊界；${report.cutDriftsOver250ms.length} 個切點的最近邊界差至少 0.25 秒。自動偵測切點代表畫面變化，需人工確認是否為編輯切點。</p><ul>${driftRows || '<li>沒有原片切點。</li>'}</ul><h2>1–5 幀超短素材格</h2><p>${shortStatus} 固定分鏡保留實測排程，不推測成 follow 延長。</p><ul>${shortRows || '<li>沒有 1–5 幀素材格。</li>'}</ul><p>${esc(report.comparisonCaveat)}</p><p><a href="input-order.tsv">編號素材順序</a> · <a href="report.json">完整資料</a></p></html>`;
}

function renderIndex(inventory, comparisons, errors) {
  const done = new Map(comparisons.map(item => [item.id, item]));
  const failures = new Map(errors.map(item => [item.id, item.error]));
  const rows = inventory.templates.map(template => {
    const ref = template.reference;
    const report = done.get(template.id);
    let status = '沒有原片分析';
    if (!template.uiReachable) status = '模板在 registry，但目前不在 UI offered 清單';
    else if (report?.referenceSourceMissing) status = `<a href="${esc(template.id)}/report.html">原片缺失，已比對 ${report.referenceFrameSampleCount} 個留存影格</a>`;
    else if (ref && !ref.sourceExists && ref.frameSamples?.length) status = `原檔本機路徑不存在，留有 ${ref.frameSamples.length} 個參考影格`;
    else if (ref && !ref.sourceExists) status = '原檔本機路徑不存在';
    else if (ref && !ref.matchedTemplate) status = '原片有分析，但沒有對應模板';
    else if (report) status = `<a href="${esc(template.id)}/report.html">已比對</a>`;
    else if (failures.has(template.id)) status = `未比對：${esc(failures.get(template.id))}`;
    else if (ref?.sourceExists) status = '有原片，尚未執行';
    return `<tr><td>${esc(template.id)}</td><td>${esc(template.name ?? '')}</td><td>${ref ? `${Number(ref.durationSeconds).toFixed(3)} 秒 / ${esc(ref.orientation)}` : '—'}</td><td>${report?.mediaCount ?? template.comparisonInputCount ?? template.sourceCount ?? template.minimum}</td><td>${status}</td></tr>`;
  }).join('\n');
  return `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>模板原版檢視</title><style>body{font:15px/1.5 system-ui;margin:24px auto;padding:0 16px;max-width:1200px;color:#222}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:8px;text-align:left;vertical-align:top}th{position:sticky;top:0;background:#eee}</style><h1>模板原版檢視</h1><p>Registry 模板 ${inventory.templateCount} 款，已登錄原片分析 ${inventory.referenceCount} 支。完成實際瀏覽器比對 ${comparisons.length} 款，失敗 ${errors.length} 款。</p><p>原始素材保存在本機 <code>${esc(referencesRoot)}</code>，本報告只連結分析中繼資料並使用原始檔抽幀。</p><table><thead><tr><th>ID</th><th>名稱</th><th>原片片長 / 方向</th><th>驗收輸入數</th><th>狀態</th></tr></thead><tbody>${rows}</tbody></table></html>`;
}

function renderSummary(results) {
  const { inventory, comparisons, errors } = results;
  const hidden = inventory.templates.filter(item => item.reference && !item.uiReachable);
  const missingOriginal = inventory.references.filter(item => !item.sourceExists);
  const rows = comparisons.map(item => {
    const delta = item.templateDurationSeconds - item.referenceDurationSeconds;
    const short = item.ultraShortPhotoSlots ? String(item.ultraShortPhotoSlots.length) : '未擷取';
    return `| ${item.id} | ${item.mediaCount} | ${item.referenceDurationSeconds.toFixed(3)}s | ${item.templateDurationSeconds.toFixed(3)}s | ${delta > 0 ? '+' : ''}${delta.toFixed(3)}s | ${item.templateOrientation} | ${item.cutDriftsOver250ms.length}/${item.sourceCutCount} | ${short} |`;
  }).join('\n');
  const anomalies = comparisons.filter(item => Math.abs(item.templateDurationSeconds - item.referenceDurationSeconds) >= 1 || item.cutDriftsOver250ms.length >= 10 || (item.ultraShortPhotoSlots?.length ?? 0) > 0)
    .map(item => `- **${item.id}**：片長 ${item.templateDurationSeconds - item.referenceDurationSeconds > 0 ? '+' : ''}${(item.templateDurationSeconds - item.referenceDurationSeconds).toFixed(3)} 秒；${item.cutDriftsOver250ms.length}/${item.sourceCutCount} 個分析切點的最近素材邊界差至少 0.25 秒；${item.ultraShortPhotoSlots ? `${item.ultraShortPhotoSlots.length} 個` : '1–5 幀照片格未擷取'}。`)
    .join('\n');
  return `# 模板原版對照摘要\n\n- Registry：${inventory.templateCount} 款。\n- 原片分析：${inventory.referenceCount} 份；UI 實測：${comparisons.length} 款；失敗：${errors.length} 款。\n- 非 UI offered、但有原片的模板：${hidden.map(item => item.id).join(', ') || '無'}。\n- 原片路徑不可讀：${missingOriginal.map(item => `${item.id}（留有 ${item.frameSamples.length} 張分析影格）`).join(', ') || '無'}。\n- 全量清單及逐款圖像：[index.html](index.html)。\n\n## UI 實測\n\n| 模板 | 輸入數 | 原片 | 預覽 | 片長差 | 方向 | 切點差 ≥250ms / 總數 | 1–5 幀照片格 |\n|---|---:|---:|---:|---:|---|---:|---:|\n${rows}\n\n## 需人工檢查\n\n${anomalies || '- 沒有超過門檻的差異。'}\n\n切點來源為 reference 分析中的自動場景變化，並以實際編輯器時間軸邊界做最近點比對；它不是原始剪輯軟體的編輯標記。每款 report.html 有同時間點畫面、完整切點列表及編號素材順序。舊批次沒有逐格 1–5 幀照片資料時會明確標示未擷取；不會把固定分鏡推測成 follow 延長。\n`;
}

await mkdir(outputRoot, { recursive: true });
// A fresh worktree intentionally omits generated local registry modules from Git.
execFileSync(process.execPath, [join(root, 'scripts/catalog.mjs')], { cwd: root, stdio: 'ignore' });
const inventory = await collectInventory();
await writeFile(join(outputRoot, 'inventory.json'), JSON.stringify(inventory, null, 2) + '\n');
if (inventoryOnly) {
  await writeFile(join(outputRoot, 'index.html'), renderIndex(inventory, [], []));
  console.log(`Inventory: ${inventory.templateCount} templates, ${inventory.referenceCount} source analyses; ${outputRoot}/index.html`);
  process.exit(0);
}
if (scriptArgs.includes('--report-only')) {
  const existing = JSON.parse(await readFile(join(outputRoot, 'results.json'), 'utf8'));
  for (const report of existing.comparisons) {
    await writeFile(join(outputRoot, report.id, 'report.html'), renderTemplateReport(report));
  }
  await writeFile(join(outputRoot, 'index.html'), renderIndex(existing.inventory, existing.comparisons, existing.errors));
  await writeFile(join(outputRoot, 'summary.md'), renderSummary(existing));
  console.log(`Updated HTML and Markdown reports for ${existing.comparisons.length} templates.`);
  process.exit(0);
}
await assertStudioIdentity();
const candidates = inventory.templates.filter(template => template.uiReachable && template.reference?.matchedTemplate && (template.reference.sourceExists || template.reference.frameSamples?.length) && (!only || only.has(template.id)));
const selected = candidates.slice(0, limit);
const browser = await chromium.launch();
const comparisons = [];
const errors = [];
let previous = null;
if (resume) {
  try { previous = JSON.parse(await readFile(join(outputRoot, 'results.json'), 'utf8')); }
  catch { /* First run has nothing to resume. */ }
}
const selectedIds = new Set(selected.map(item => item.id));
if (previous) {
  comparisons.push(...previous.comparisons.filter(item => !selectedIds.has(item.id)));
  errors.push(...previous.errors.filter(item => !selectedIds.has(item.id)));
}
let completedThisRun = 0;
try {
  for (const template of selected) {
    const reference = template.reference;
    const inputCount = countOverrides.get(template.id) ?? template.comparisonInputCount;
    const runTemplate = {
      ...template,
      comparisonInputCount: inputCount,
      inputCountBasis: countOverrides.has(template.id) ? '原片 sceneCount 對照重跑' : template.inputCountBasis,
    };
    console.log(`Comparing ${template.id} (${reference.durationSeconds}s, ${reference.orientation}, ${inputCount} inputs; ${runTemplate.inputCountBasis})`);
    try {
      const report = await compareOne(browser, runTemplate, reference);
      comparisons.push(report);
      completedThisRun += 1;
      console.log(`  done: ${report.templateDurationSeconds}s, ${report.templateOrientation}, ${report.cutDriftsOver250ms.length} cut offsets >= 250ms`);
    } catch (error) {
      errors.push({ id: template.id, error: error.message });
      console.error(`  failed: ${error.message}`);
    }
  }
} finally {
  await browser.close();
}

const results = { generatedAt: new Date().toISOString(), inventory, comparisons, errors, sourceRoot: referencesRoot, fixtureRoot };
for (const report of comparisons) {
  await writeFile(join(outputRoot, report.id, 'report.html'), renderTemplateReport(report));
}
await writeFile(join(outputRoot, 'results.json'), JSON.stringify(results, null, 2) + '\n');
await writeFile(join(outputRoot, 'index.html'), renderIndex(inventory, comparisons, errors));
await writeFile(join(outputRoot, 'summary.md'), renderSummary(results));
console.log(`Compared ${completedThisRun}/${selected.length} this run; total reports ${comparisons.length}; errors ${errors.length}; report ${join(outputRoot, 'index.html')}`);
