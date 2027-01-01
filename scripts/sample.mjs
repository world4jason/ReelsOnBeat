import { chromium } from 'playwright';
import { mkdir, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { moonSamples } from '../src/config/samples.ts';
import { mediaLimit } from '../src/core/timeline.ts';
import { assertStudioIdentity, studioUrl } from './workspace/config.mjs';
import { enterQueue } from './verification/queue.mjs';
import { startExport } from './verification/start-export.mjs';
import { loadNumberedMedia, captureNumberedPreview, writeNumberedEvidence } from './verification/numbered.mjs';

const [id, length = 'original', ...input] = process.argv.slice(2);
const base = fileURLToPath(new URL('..', import.meta.url));
if (!/^[a-z][a-z0-9-]*$/.test(id ?? '') || !['original','30','45','60','follow'].includes(length))
  throw Error('node scripts/sample.mjs <template-id> [original|30|45|60|follow] [media files ... | --numbered [count]]');
const numbered = input[0] === '--numbered'
  ? await loadNumberedMedia(base, id, input[1] === undefined ? undefined : Number(input[1]))
  : null;
const photos = numbered ? numbered.entries.map(entry => entry.path) : input.length ? input.map(file => resolve(file)) :
  id === 'to-the-moon' && length === 'original' ? moonSamples.map(({ file }) => join(base, 'public/samples', file)) :
  (id === 'cinema' ? [11,10,2,5,9,6,8,1,12] : [10,2,1,5,8,9,6,12,11]).map(n => join(base, 'public/samples', String(n).padStart(2, '0') + '.webp'));
if (photos.length < 6 || photos.length > mediaLimit(id)) throw Error(`Provide 6 to ${mediaLimit(id)} photos or clips.`);
for (const photo of photos) await stat(photo);
await enterQueue('sample', { kind: 'light' });
await assertStudioIdentity();
const dir = join(base, 'studio/renders', id, new Date().toISOString().replaceAll(':','-'));
await mkdir(dir, {recursive: true});
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 430, height: 880 } });
  page.setDefaultTimeout(20000);
  page.on('pageerror', err => console.error(err.message));
  await page.goto(studioUrl() + '/zh-tw');
  const card = page.locator('[data-testid="template-card"][data-id="' + id + '"]').first();
  const hint = (await card.innerText()).match(/(固定|至少)\s*(\d+) 個素材/u);
  if (!input.length) {
    if (hint) {
      const needed = Number(hint[2]);
      const source = photos.slice();
      if (hint[1] === '固定') photos.splice(needed);
      while (photos.length < needed) photos.push(source[photos.length % source.length]);
    }
  }
  await card.getByRole('button').first().click();
  const dialog = page.getByRole('dialog');
  const choosing = page.waitForEvent('filechooser');
  await dialog.getByRole('button', {name: /選(?:照片|素材)/}).click();
  await (await choosing).setFiles(photos);
  await page.locator('[data-testid="preview-canvas"][data-template="' + id + '"]').waitFor({timeout:90000});
  await page.locator('main[data-import-state="completed"]').waitFor({state:'attached',timeout:90000});
  const settings = page.getByRole('button', {name:'模板與配樂', exact:true});
  if (await settings.isVisible()) await settings.click();
  const mode = length === 'original' ? '原版' : length === 'follow' ? '跟拍' : length+' 秒';
  const option = page.getByRole('button', {name: mode, exact:true});
  if (await option.isVisible()) await option.click();
  // The current editor can derive the duration directly from the media count.
  // A fixed cut has no length picker. Never label a shorter export as 60 s.
  const frames = Number(await page.getByTestId('cut-length').getAttribute('data-frames'));
  // The Photo Dump minute preset is the fixed 63-second reference cut.
  const expectedSeconds = id === 'photo-dump' && ['original', '60'].includes(length)
    ? 63 : ['original', 'follow'].includes(length) ? undefined : Number(length);
  if (!frames || (expectedSeconds !== undefined && frames !== expectedSeconds * 30)) {
    throw Error(`Requested ${length}, editor shows ${frames} frames. Check the template and media count.`);
  }
  const make = page.locator('button[data-return="make"]');
  if (!(await make.innerText()).includes('製作影片')) throw Error(await make.innerText());
  await page.screenshot({path:join(dir, 'editor.png')});
  const evidence = numbered && {
    entries: numbered.entries, templateId: id, outputDir: join(dir, 'numbered'), totalFrames: frames,
  };
  const samples = evidence && await captureNumberedPreview({ ...evidence, page });
  await startExport(page, '1080');
  const link = page.getByRole('link',{name:'下載影片檔'});
  await link.waitFor({timeout:180000});
  const downloading = page.waitForEvent('download');
  await link.click();
  const file = join(dir, id+'-'+length+'.mp4');
  await (await downloading).saveAs(file);
  const info = JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_name,width,height,duration,nb_frames','-of','json',file]));
  const video = info.streams.find(t=>t.codec_name === 'h264');
  if (!video || Number(video.nb_frames) !== frames || Math.abs(+video.duration - frames / 30) > 0.05 ||
      (length === 'follow' && frames > 1800 && hint?.[1] !== '固定')) throw Error('Unexpected video format or duration');
  execFileSync('ffmpeg',['-v','error','-i',file,'-vf','fps=12/'+Number(video.duration).toFixed(4)+',scale=224:-2,tile=4x3','-frames:v','1',join(dir,'frames.jpg')]);
  if (evidence) {
    await writeNumberedEvidence({ ...evidence, videoPath: file, samples });
    console.log(join(evidence.outputDir, 'report.html'));
  }
  console.log(file, info.streams);
} finally {
  await browser.close();
}
