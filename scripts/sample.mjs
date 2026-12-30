import { chromium } from 'playwright';
import { mkdir, stat } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const [id, length = 'original', ...input] = process.argv.slice(2);
const base = fileURLToPath(new URL('..', import.meta.url));
if (!/^[a-z][a-z0-9-]*$/.test(id ?? '') || !['original','30','45','60','follow'].includes(length))
  throw Error('node scripts/sample.mjs <template-id> [original|30|45|60|follow] [media files ...]');
const photos = input.length ? input.map(file => resolve(file)) :
  (id === 'cinema' ? [11,10,2,5,9,6,8,1,12] : [10,2,1,5,8,9,6,12,11]).map(n => join(base, 'public/samples', String(n).padStart(2, '0') + '.webp'));
if (photos.length < 6 || photos.length > 187) throw Error('Provide 6 to 187 photos or clips.');
for (const photo of photos) await stat(photo);
const dir = join(base, 'studio/renders', id, new Date().toISOString().replaceAll(':','-'));
await mkdir(dir, {recursive: true});
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 430, height: 880 } });
  page.setDefaultTimeout(20000);
  page.on('pageerror', err => console.error(err.message));
  await page.goto('http://127.0.0.1:3210/zh-tw');
  const card = page.locator('[data-testid="template-card"][data-id="' + id + '"]');
  await card.getByRole('button').first().click();
  const dialog = page.getByRole('dialog');
  const choosing = page.waitForEvent('filechooser');
  await dialog.getByRole('button', {name: /選照片/}).click();
  await (await choosing).setFiles(photos);
  await page.locator('[data-testid="preview-canvas"][data-template="' + id + '"]').waitFor({timeout:90000});
  const settings = page.getByRole('button', {name:'模板與配樂', exact:true});
  if (await settings.isVisible()) await settings.click();
  const mode = length === 'original' ? '原版' : length === 'follow' ? '跟拍' : length+' 秒';
  const option = page.getByRole('button', {name: mode, exact:true});
  if (length === '60' && !await option.count()) {
    await page.getByRole('button',{name:'跟拍',exact:true}).click();
  } else await option.click();
  await page.screenshot({path:join(dir, 'editor.png')});
  await page.getByRole('button',{name:'製作影片',exact:true}).click();
  const link = page.getByRole('link',{name:'下載影片檔'});
  await link.waitFor({timeout:180000});
  const downloading = page.waitForEvent('download');
  await link.click();
  const file = join(dir, id+'-'+length+'.mp4');
  await (await downloading).saveAs(file);
  const info = JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_name,width,height,duration,nb_frames','-of','json',file]));
  const video = info.streams.find(t=>t.codec_name === 'h264');
  if (!video || (length === 'follow' ? !(+video.duration > 0 && +video.duration <= 60) : length !== 'original' && Math.abs(+video.duration - Number(length)) > 0.05)) throw Error('Unexpected video format or duration');
  execFileSync('ffmpeg',['-v','error','-i',file,'-vf','fps=12/'+Number(video.duration).toFixed(4)+',scale=224:-2,tile=4x3','-frames:v','1',join(dir,'frames.jpg')]);
  console.log(file, info.streams);
} finally {
  await browser.close();
}
