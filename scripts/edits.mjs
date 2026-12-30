import { spawnSync } from 'node:child_process';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import { basename, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const studioDir = fileURLToPath(new URL('../studio/', import.meta.url));
const fps = 30;
const templates = {
  cinema: {
    totalFrames: 963, introFrames: 450,
    sections: [[0, 138, '片頭光效'], [138, 217, '觀眾選擇'], [217, 282, '載入轉場'], [282, 360, '年度詳情'], [360, 446, '播放介面'], [446, 507, '電視轉場'], [507, 624, '照片蒙太奇 01'], [624, 738, '照片蒙太奇 02'], [738, 847, '照片蒙太奇 03'], [847, 963, '照片蒙太奇 04']],
  },
  calling: {
    totalFrames: 1066, introFrames: 162,
    sections: [[0, 110, '來年標題'], [110, 162, 'but 轉場'], [162, 299, '回顧片段 01'], [299, 433, '回顧片段 02'], [433, 593, '回顧片段 03'], [593, 742, '回顧片段 04'], [742, 890, '回顧片段 05'], [890, 1037, '回顧片段 06'], [1037, 1066, '淡出片尾']],
  },
};

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} failed: ${result.stderr || result.stdout}`);
  return result.stdout;
}

function safeUnder(directory, candidate) {
  const root = resolve(directory);
  const path = resolve(candidate);
  return path === root || path.startsWith(root + sep);
}

async function findLatestRender(slug) {
  const renderRoot = join(studioDir, 'renders', slug);
  if (!safeUnder(join(studioDir, 'renders'), renderRoot)) throw new Error('Invalid template path.');
  const directories = await readdir(renderRoot, { withFileTypes: true }).catch((error) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const candidates = [];
  for (const directory of directories) {
    if (!directory.isDirectory()) continue;
    const renderDir = join(renderRoot, directory.name);
    const files = await readdir(renderDir, { withFileTypes: true }).catch(() => []);
    for (const file of files) {
      if (!file.isFile() || !file.name.toLowerCase().endsWith('.mp4')) continue;
      const path = join(renderDir, file.name);
      try {
        const probe = JSON.parse(run('ffprobe', [
          '-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,avg_frame_rate,nb_frames',
          '-show_entries', 'format=duration', '-of', 'json', path,
        ]));
        const video = probe.streams?.find((stream) => stream.codec_type === 'video');
        const audio = probe.streams?.find((stream) => stream.codec_type === 'audio');
        if (!video || video.codec_name !== 'h264' || video.avg_frame_rate !== '30/1') continue;
        const frames = Number(video.nb_frames);
        if (!Number.isSafeInteger(frames) || frames < 1) continue;
        candidates.push({ path, video, audio, frames, modified: (await stat(path)).mtimeMs });
      } catch {
        // Ignore incomplete or invalid exports and keep looking for the latest successful render.
      }
    }
  }
  candidates.sort((a, b) => b.modified - a.modified);
  if (!candidates.length) throw new Error(`No successful 30 fps H.264 render found for template “${slug}”.`);
  return candidates[0];
}

function mapFrame(frame, baseFrames, baseIntro, outputFrames) {
  if (frame <= baseIntro) return Math.min(outputFrames, frame);
  return Math.min(outputFrames, Math.ceil(baseIntro + (frame - baseIntro) * (outputFrames - 1 - baseIntro) / (baseFrames - 1 - baseIntro)));
}

function segmentsFor(slug, frames) {
  const spec = templates[slug];
  if (!spec) {
    const count = Math.min(6, frames);
    return Array.from({ length: count }, (_, index) => ({
      startFrame: Math.round(index * frames / count), endFrame: Math.round((index + 1) * frames / count),
      name: `片段 ${String(index + 1).padStart(2, '0')}`,
    }));
  }
  const result = [];
  for (const [start, end, name] of spec.sections) {
    const startFrame = mapFrame(start, spec.totalFrames, spec.introFrames, frames);
    const endFrame = mapFrame(end, spec.totalFrames, spec.introFrames, frames);
    if (endFrame > startFrame) result.push({ startFrame, endFrame, name });
  }
  if (result[0]?.startFrame !== 0) throw new Error(`Could not map ${slug} sections onto the rendered length.`);
  if (result[result.length - 1]?.endFrame !== frames) result[result.length - 1].endFrame = frames;
  return result;
}

async function createHandoff(slug) {
  const source = await findLatestRender(slug);
  const segments = segmentsFor(slug, source.frames);
  const coveredFrames = segments.reduce((sum, segment) => sum + segment.endFrame - segment.startFrame, 0);
  if (coveredFrames !== source.frames) throw new Error(`Segment map covers ${coveredFrames} of ${source.frames} frames.`);

  const targetRoot = join(studioDir, 'handoffs', slug);
  if (!safeUnder(join(studioDir, 'handoffs'), targetRoot)) throw new Error('Invalid output path.');
  await mkdir(targetRoot, { recursive: true });
  const outputDir = join(targetRoot, new Date().toISOString().replaceAll(':', '-'));
  await mkdir(outputDir, { recursive: false });
  const manifest = {
    template: slug, source: source.path, fps, frameCount: source.frames,
    durationSeconds: source.frames / fps, audio: source.audio ? 'soundtrack.m4a' : null, segments: [],
  };

  for (const [index, segment] of segments.entries()) {
    const safeName = segment.name.replaceAll(/[^\p{L}\p{N}-]+/gu, '-');
    const filename = `${String(index + 1).padStart(2, '0')}-${slug}-${safeName}.mp4`;
    const target = join(outputDir, filename);
    const frameCount = segment.endFrame - segment.startFrame;
    run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-i', source.path, '-map', '0:v:0',
      '-vf', `trim=start_frame=${segment.startFrame}:end_frame=${segment.endFrame},setpts=PTS-STARTPTS`,
      '-frames:v', String(frameCount), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart', target,
    ]);
    const actual = JSON.parse(run('ffprobe', [
      '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=nb_frames,avg_frame_rate', '-of', 'json', target,
    ])).streams?.[0];
    if (Number(actual?.nb_frames) !== frameCount || actual?.avg_frame_rate !== '30/1') {
      throw new Error(`Frame-count verification failed for ${basename(target)} (${actual?.nb_frames ?? 'unknown'} / ${frameCount}).`);
    }
    manifest.segments.push({ filename, name: segment.name, startFrame: segment.startFrame, endFrame: segment.endFrame, frames: frameCount, durationSeconds: frameCount / fps });
  }

  if (source.audio) {
    run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-i', source.path, '-map', '0:a:0', '-vn',
      '-af', `atrim=duration=${source.frames / fps},asetpts=PTS-STARTPTS`, '-c:a', 'aac', '-b:a', '192k',
      '-movflags', '+faststart', join(outputDir, 'soundtrack.m4a'),
    ]);
  }

  const readme = [
    `# ${slug} · Edits 匯入包`, '',
    `總長 ${(source.frames / fps).toFixed(3)} 秒，${source.frames} 格，${fps} fps。影片已按順序切成獨立片段，逐段影格數檢查通過。`, '',
    '## 在 Edits 裡組回影片', '',
    '1. 建立與來源方向相同的專案，匯入以下編號 MP4，按檔名順序放到同一條影片軌。',
    '2. 若資料夾有 `soundtrack.m4a`，把它從 0 秒放在音訊軌，長度覆蓋整支影片。',
    '3. 片段間不要加空白或轉場，接縫會和來源連續。', '',
    '這份資料夾提供可匯入的影片分段與音軌，不含 Edits 專用的原生可編輯專案檔。', '',
    '## 片段時序', '', '| 檔案 | 段落 | 起始 | 格數 | 時長 |', '| --- | --- | ---: | ---: | ---: |',
    ...manifest.segments.map((segment) => `| ${segment.filename} | ${segment.name} | ${(segment.startFrame / fps).toFixed(3)} 秒 | ${segment.frames} | ${segment.durationSeconds.toFixed(3)} 秒 |`),
    '', `原始 ReelsOnBeat 渲染檔：\`${source.path}\``, '',
  ].join('\n');
  await writeFile(join(outputDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  await writeFile(join(outputDir, 'README.md'), readme, 'utf8');
  return { ...manifest, outputDir };
}

const slug = process.argv[2];
if (!/^[a-z][a-z0-9-]*$/.test(slug ?? '')) throw new Error('Usage: node scripts/edits.mjs <template-id>');
console.log(JSON.stringify(await createHandoff(slug), null, 2));
