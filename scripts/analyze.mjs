#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CUT_THRESHOLD = 0.30;
const MAX_SAMPLES_PER_SHEET = 20;
const COLUMNS = 4;

function usage() {
  console.error('Usage: node scripts/analyze.mjs <video-file> <slug>');
  console.error('Example: node scripts/analyze.mjs "$HOME/Downloads/recap.mp4" travel-recap');
  process.exit(2);
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    const stdout = [];
    const stderr = [];
    let outBytes = 0;
    let errBytes = 0;
    child.stdout.on('data', (part) => {
      outBytes += part.length;
      if (outBytes < 32 * 1024 * 1024) stdout.push(part);
    });
    child.stderr.on('data', (part) => {
      errBytes += part.length;
      if (errBytes < 32 * 1024 * 1024) stderr.push(part);
    });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      const result = { code, signal, stdout: Buffer.concat(stdout).toString(), stderr: Buffer.concat(stderr).toString() };
      if (code === 0) resolve(result);
      else reject(new Error(`${command} exited ${signal ? `on ${signal}` : `with code ${code}`}.\n${result.stderr.slice(-4000)}`));
    });
  });
}

function number(value, fallback = null) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function ratio(value) {
  if (typeof value !== 'string') return null;
  const [top, bottom] = value.split('/').map(Number);
  return Number.isFinite(top) && Number.isFinite(bottom) && bottom !== 0 ? top / bottom : null;
}

function clock(seconds) {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const whole = Math.floor(safe % 60);
  const millis = Math.round((safe - Math.floor(safe)) * 1000).toString().padStart(3, '0');
  return `${minutes}:${String(whole).padStart(2, '0')}.${millis}`;
}

function sceneTimes(stderr) {
  const times = [];
  for (const match of stderr.matchAll(/pts_time:([0-9]+(?:\.[0-9]+)?)/g)) {
    const time = Number(match[1]);
    if (Number.isFinite(time) && (!times.length || time - times.at(-1) > 0.12)) times.push(time);
  }
  return times;
}

function sampleTimes(duration, cuts) {
  const boundaries = [0, ...cuts.filter((cut) => cut > 0.05 && cut < duration - 0.05), duration];
  return boundaries.slice(0, -1).map((start, index) => {
    const end = boundaries[index + 1];
    return Math.min(duration - 0.04, Math.max(0, (start + end) / 2));
  });
}

function videoInfo(stream, format) {
  const rawW = number(stream.width, 0);
  const rawH = number(stream.height, 0);
  const sideRotation = stream.side_data_list?.find((item) => Number.isFinite(Number(item.rotation)))?.rotation;
  const rotation = ((number(sideRotation, number(stream.tags?.rotate, 0)) % 360) + 360) % 360;
  const swaps = rotation === 90 || rotation === 270;
  const width = swaps ? rawH : rawW;
  const height = swaps ? rawW : rawH;
  const fps = ratio(stream.avg_frame_rate) ?? ratio(stream.r_frame_rate);
  const duration = number(stream.duration, number(format.duration));
  const frameCount = number(stream.nb_frames, duration !== null && fps !== null ? Math.round(duration * fps) : null);
  return {
    codec: stream.codec_name ?? null,
    profile: stream.profile ?? null,
    encodedWidth: rawW,
    encodedHeight: rawH,
    displayWidth: width,
    displayHeight: height,
    rotationDegrees: rotation,
    orientation: width === height ? 'square' : width > height ? 'landscape' : 'portrait',
    frameRate: fps,
    frameCount,
    pixelFormat: stream.pix_fmt ?? null,
    durationSeconds: duration,
  };
}

const GLYPHS = {
  '0': ['11111', '10001', '10011', '10101', '11001', '10001', '11111'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['11110', '00001', '00001', '11110', '10000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['10010', '10010', '10010', '11111', '00010', '00010', '00010'],
  '5': ['11111', '10000', '10000', '11110', '00001', '00001', '11110'],
  '6': ['01111', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '11110'],
  ':': ['00', '11', '11', '00', '11', '11', '00'],
  '.': ['0', '0', '0', '0', '0', '1', '1'],
};

function ppmPixels(buffer) {
  let cursor = 0;
  const token = () => {
    while (cursor < buffer.length && /\s/.test(String.fromCharCode(buffer[cursor]))) cursor++;
    const start = cursor;
    while (cursor < buffer.length && !/\s/.test(String.fromCharCode(buffer[cursor]))) cursor++;
    const result = buffer.subarray(start, cursor).toString();
    cursor++;
    return result;
  };
  const magic = token();
  const width = Number(token());
  const height = Number(token());
  const max = Number(token());
  if (magic !== 'P6' || max !== 255 || !width || !height) throw new Error('Could not read an FFmpeg PPM frame.');
  const pixels = buffer.subarray(cursor);
  if (pixels.length < width * height * 3) throw new Error('FFmpeg returned a truncated PPM frame.');
  return { width, height, pixels: Buffer.from(pixels.subarray(0, width * height * 3)) };
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(name, data) {
  const type = Buffer.from(name);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
  return Buffer.concat([length, type, data, crc]);
}

function encodePng(width, height, pixels) {
  const rows = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    rows[y * (width * 3 + 1)] = 0;
    pixels.copy(rows, y * (width * 3 + 1) + 1, y * width * 3, (y + 1) * width * 3);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(rows)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function writeRect(target, targetWidth, x, y, width, height, color) {
  for (let row = Math.max(0, y); row < Math.min(Math.floor(target.length / (targetWidth * 3)), y + height); row++) {
    for (let col = Math.max(0, x); col < Math.min(targetWidth, x + width); col++) {
      const index = (row * targetWidth + col) * 3;
      target[index] = color[0];
      target[index + 1] = color[1];
      target[index + 2] = color[2];
    }
  }
}

function drawTimestamp(target, targetWidth, x, y, label) {
  const scale = 2;
  const advance = 6 * scale;
  const width = label.length * advance + 12;
  writeRect(target, targetWidth, x, y, width, 26, [0, 0, 0]);
  for (const [index, char] of [...label].entries()) {
    const glyph = GLYPHS[char];
    if (!glyph) continue;
    for (const [gy, row] of glyph.entries()) {
      for (const [gx, bit] of [...row].entries()) {
        if (bit !== '1') continue;
        writeRect(target, targetWidth, x + 6 + index * advance + gx * scale,
          y + 6 + gy * scale, scale, scale, [255, 255, 255]);
      }
    }
  }
}

async function extractFrames(input, folder, samples, dimensions) {
  const cell = dimensions.orientation === 'portrait' ? { width: 216, height: 384 } :
    dimensions.orientation === 'square' ? { width: 256, height: 256 } : { width: 384, height: 216 };
  const scale = `scale=${cell.width}:${cell.height}:force_original_aspect_ratio=decrease,pad=${cell.width}:${cell.height}:(ow-iw)/2:(oh-ih)/2:color=black`;
  const records = [];
  for (const [index, timeSeconds] of samples.entries()) {
    const ppmFile = `frames/frame-${String(index + 1).padStart(3, '0')}.ppm`;
    const file = `frames/frame-${String(index + 1).padStart(3, '0')}-${timeSeconds.toFixed(3)}s.png`;
    await run('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-ss', timeSeconds.toFixed(3), '-i', input,
      '-an', '-frames:v', '1', '-vf', scale, '-vcodec', 'ppm', '-y', ppmFile,
    ], { cwd: folder });
    const image = ppmPixels(await readFile(path.join(folder, ppmFile)));
    await rm(path.join(folder, ppmFile));
    await writeFile(path.join(folder, file), encodePng(image.width, image.height, image.pixels));
    records.push({ timeSeconds: Number(timeSeconds.toFixed(3)), file, image });
  }
  return records;
}

async function makeContactSheets(folder, records) {
  const contactSheets = [];
  for (let offset = 0, sheet = 1; offset < records.length; offset += MAX_SAMPLES_PER_SHEET, sheet++) {
    const chunk = records.slice(offset, offset + MAX_SAMPLES_PER_SHEET);
    const output = `contact-sheet-${String(sheet).padStart(2, '0')}.png`;
    const rows = Math.ceil(chunk.length / COLUMNS);
    const cellWidth = chunk[0].image.width;
    const cellHeight = chunk[0].image.height;
    const margin = 12;
    const gap = 8;
    const width = margin * 2 + COLUMNS * cellWidth + (COLUMNS - 1) * gap;
    const height = margin * 2 + rows * cellHeight + (rows - 1) * gap;
    const pixels = Buffer.alloc(width * height * 3);
    for (let i = 0; i < chunk.length; i++) {
      const record = chunk[i];
      const x = margin + (i % COLUMNS) * (cellWidth + gap);
      const y = margin + Math.floor(i / COLUMNS) * (cellHeight + gap);
      for (let row = 0; row < cellHeight; row++) {
        record.image.pixels.copy(pixels, ((y + row) * width + x) * 3, row * cellWidth * 3, (row + 1) * cellWidth * 3);
      }
      drawTimestamp(pixels, width, x + 5, y + 5, clock(record.timeSeconds));
    }
    await writeFile(path.join(folder, output), encodePng(width, height, pixels));
    contactSheets.push(output);
  }
  return contactSheets;
}

async function main() {
  const [inputArg, slug] = process.argv.slice(2);
  if (!inputArg || !slug || process.argv.length !== 4 || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(slug)) usage();
  const input = path.resolve(inputArg);
  try {
    await stat(input);
  } catch {
    throw new Error(`Input video not found: ${input}`);
  }

  const references = path.join(ROOT, 'studio', 'references');
  const destination = path.join(references, slug);
  await mkdir(references, { recursive: true });
  try {
    await stat(destination);
    throw new Error(`Reference folder already exists: ${destination}. Choose a new slug or archive the existing folder first.`);
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }

  const temp = await mkdtemp(path.join(references, `.${slug}-analysis-`));
  try {
    const probed = await run('ffprobe', [
      '-v', 'error', '-show_format', '-show_streams', '-print_format', 'json', input,
    ]);
    const probe = JSON.parse(probed.stdout);
    const stream = probe.streams?.find((candidate) => candidate.codec_type === 'video');
    const durationSeconds = number(stream?.duration, number(probe.format?.duration));
    if (!stream || durationSeconds === null || durationSeconds <= 0) throw new Error('The input does not contain a readable video stream.');
    const audioStream = probe.streams?.find((candidate) => candidate.codec_type === 'audio');
    const video = videoInfo(stream, probe.format);

    const detected = await run('ffmpeg', [
      '-hide_banner', '-nostats', '-i', input,
      '-vf', `select='gt(scene,${CUT_THRESHOLD})',showinfo`,
      '-an', '-f', 'null', '-',
    ]).catch((error) => {
      // FFmpeg reports decode and showinfo diagnostics to stderr. A null muxer often ends with a
      // harmless no-output notice, but process errors still carry a useful last line.
      throw new Error(`Scene detection failed. ${error.message}`);
    });
    const cuts = sceneTimes(detected.stderr).filter((time) => time > 0.08 && time < durationSeconds - 0.08);
    const samples = sampleTimes(durationSeconds, cuts);
    const frameDirectory = path.join(temp, 'frames');
    await mkdir(frameDirectory);
    const records = await extractFrames(input, temp, samples, video);
    const contactSheets = await makeContactSheets(temp, records);

    const audioFile = audioStream ? 'audio.m4a' : null;
    let audioExtraction = null;
    if (audioStream) {
      try {
        await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', input, '-map', '0:a:0', '-vn', '-c:a', 'copy', '-y', audioFile], { cwd: temp });
        audioExtraction = 'stream copy';
      } catch {
        await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', input, '-map', '0:a:0', '-vn', '-c:a', 'aac', '-b:a', '192k', '-y', audioFile], { cwd: temp });
        audioExtraction = 'AAC 192 kb/s fallback';
      }
    }

    const boundaries = [0, ...cuts, durationSeconds];
    const scenes = boundaries.slice(0, -1).map((startSeconds, index) => {
      const endSeconds = boundaries[index + 1];
      return {
        index: index + 1,
        startSeconds: Number(startSeconds.toFixed(3)),
        endSeconds: Number(endSeconds.toFixed(3)),
        durationSeconds: Number((endSeconds - startSeconds).toFixed(3)),
        sampleTimeSeconds: records[index]?.timeSeconds ?? null,
        sampleFile: records[index]?.file ?? null,
      };
    });
    const contactSheet = contactSheets[0] ?? null;
    const source = {
      schemaVersion: 1,
      slug,
      sourcePath: input,
      sourceFile: path.basename(input),
      analyzedAt: new Date().toISOString(),
      durationSeconds: Number(durationSeconds.toFixed(3)),
      orientation: video.orientation,
      hasAudio: Boolean(audioStream),
      sceneCutThreshold: CUT_THRESHOLD,
      sceneCutsSeconds: cuts.map((time) => Number(time.toFixed(3))),
      sceneCount: scenes.length,
      contactSheet,
      contactSheets,
      sampleFrames: records.map(({ timeSeconds, file }) => ({ timeSeconds, file })),
      audioFile,
      audioExtraction,
      video,
      audio: audioStream ? {
        codec: audioStream.codec_name ?? null,
        profile: audioStream.profile ?? null,
        sampleRate: number(audioStream.sample_rate),
        channels: number(audioStream.channels),
        channelLayout: audioStream.channel_layout ?? null,
        durationSeconds: number(audioStream.duration, durationSeconds),
      } : null,
      scenes,
    };
    await writeFile(path.join(temp, 'source.json'), `${JSON.stringify(source, null, 2)}\n`);

    const cutsText = cuts.length ? cuts.map((time) => `- ${clock(time)} (${time.toFixed(3)} s)`).join('\n') : '- No cuts exceeded the scene-detection threshold.';
    const sceneText = scenes.map((scene) =>
      `| ${scene.index} | ${clock(scene.startSeconds)} | ${clock(scene.endSeconds)} | ${scene.durationSeconds.toFixed(3)} s | ${scene.sampleFile ?? 'n/a'} |`).join('\n');
    const report = `# Reference video analysis — ${slug}\n\n` +
      `- Source: \`${input}\`\n- Duration: ${durationSeconds.toFixed(3)} seconds\n` +
      `- Display: ${video.displayWidth} × ${video.displayHeight} (${video.orientation}, ${video.rotationDegrees}° rotation metadata)\n` +
      `- Video: ${video.codec ?? 'unknown'}${video.frameRate ? `, ${video.frameRate.toFixed(3)} fps` : ''}${video.frameCount ? `, ${video.frameCount} frames` : ''}\n` +
      `- Audio: ${audioStream ? `${audioStream.codec_name ?? 'unknown'}, ${audioStream.sample_rate ?? '?'} Hz, ${audioStream.channels ?? '?'} channel(s), extracted to \`${audioFile}\` (${audioExtraction})` : 'none'}\n` +
      `- Detected scene changes: ${cuts.length} at threshold ${CUT_THRESHOLD} (${scenes.length} shots)\n\n` +
      `## Cut points\n\n${cutsText}\n\n` +
      `## Shot map\n\n| Shot | Start | End | Length | Midpoint frame |\n|---:|---:|---:|---:|---|\n${sceneText}\n\n` +
      `## Contact sheets\n\n${contactSheets.map((file) => `- ![${file}](${file})`).join('\n')}\n\n` +
      `Use \`source.json\` for exact source timing and stream facts. Review the contact sheets and audio before choosing which cuts, beats, titles, and camera moves to reproduce.\n`;
    await writeFile(path.join(temp, 'report.md'), report);

    try {
      await stat(destination);
      throw new Error(`Reference folder appeared during analysis: ${destination}. Existing files were left untouched.`);
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    await rename(temp, destination);
    console.log(`Analysis saved to ${path.relative(ROOT, destination)}/`);
    console.log(`  ${scenes.length} shots, ${cuts.length} cuts, ${video.orientation} ${video.displayWidth}×${video.displayHeight}, ${durationSeconds.toFixed(3)} s`);
    console.log(`  report.md · source.json · ${contactSheets.length} contact sheet(s)${audioFile ? ' · audio.m4a' : ''}`);
  } catch (error) {
    await rm(temp, { recursive: true, force: true });
    throw error;
  }
}

main().catch((error) => {
  console.error(`Video analysis failed: ${error.message}`);
  process.exitCode = 1;
});
