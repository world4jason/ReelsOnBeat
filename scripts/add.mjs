#!/usr/bin/env node
/** Add a local video as a reusable draft template. All subprocesses receive argv arrays. */
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { copyFile, lstat, mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const runFile = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SLUG = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const names = ['base', '30', '45', '60'];

function validateSlug(slug) {
  if (!SLUG.test(slug) || slug.length > 64) throw new Error('Slug must be 1–64 lowercase letters, numbers, or single hyphens, starting with a letter.');
  return slug;
}

function validateName(name) {
  const clean = name?.trim();
  if (!clean || [...clean].length > 40 || /[\p{Cc}\p{Cf}]/u.test(clean)) throw new Error('Display name must be 1–40 visible characters on one line.');
  return clean;
}

async function exists(file) {
  try { await lstat(file); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
}

async function preflight(project, slug, analyzedReference = false) {
  const catalogFile = path.join(project, 'src/templates/local/catalog.json');
  let catalog = {};
  if (await exists(catalogFile)) catalog = JSON.parse(await readFile(catalogFile, 'utf8'));
  if (Object.hasOwn(catalog, slug)) throw new Error(`Template “${slug}” already exists in the catalog.`);
  const ids = await readFile(path.join(project, 'src/core/template-ids.ts'), 'utf8');
  if (ids.includes(`'${slug}'`) || ids.includes(`"${slug}"`)) throw new Error(`Template “${slug}” is a built-in ID.`);
  const files = [
    path.join(project, 'src/templates', `${slug}.ts`),
    path.join(project, 'src/templates/local', `${slug}.ts`),
    ...(analyzedReference ? [] : [path.join(project, 'studio/references', slug)]),
    ...names.map(name => path.join(project, 'public/audio', `${slug}${name === 'base' ? '' : `-${name}`}.m4a`)),
  ];
  for (const file of files) if (await exists(file)) throw new Error(`Refusing to overwrite ${file}`);
}

function tempoFilter(ratio) {
  const filters = [];
  while (ratio > 2) { filters.push('atempo=2'); ratio /= 2; }
  while (ratio < 0.5) { filters.push('atempo=0.5'); ratio /= 0.5; }
  filters.push(`atempo=${ratio.toFixed(8)}`);
  return filters.join(',');
}

async function encodeAudio(source, destination, sourceSeconds, targetSeconds) {
  const intro = Math.min(5, sourceSeconds * 0.2, targetSeconds * 0.2);
  const tail = Math.min(1.5, sourceSeconds * 0.1);
  let filter;
  if (Math.abs(sourceSeconds - targetSeconds) < 0.025) {
    filter = `[0:a]atrim=duration=${targetSeconds},asetpts=PTS-STARTPTS,apad,atrim=duration=${targetSeconds}[a]`;
  } else if (sourceSeconds > targetSeconds) {
    const sourceBody = sourceSeconds - intro;
    const targetBody = targetSeconds - intro;
    filter = `[0:a]atrim=duration=${intro},asetpts=PTS-STARTPTS[i];` +
      `[0:a]atrim=start=${intro}:end=${sourceSeconds},asetpts=PTS-STARTPTS,${tempoFilter(sourceBody / targetBody)}[m];` +
      `[i][m]concat=n=2:v=0:a=1,apad,atrim=duration=${targetSeconds}[a]`;
  } else {
    // Preserve the opening and closing cue. Extend the middle at its original pitch.
    const middleStart = Math.min(intro, sourceSeconds - tail - 0.2);
    const middleEnd = sourceSeconds - tail;
    const repeatSeconds = targetSeconds - sourceSeconds;
    const middleSeconds = middleEnd - middleStart;
    const tempo = middleSeconds / repeatSeconds;
    if (tempo >= 0.5) {
      filter = `[0:a]atrim=start=0:end=${middleEnd},asetpts=PTS-STARTPTS[i];` +
        `[0:a]atrim=start=${middleStart}:end=${middleEnd},asetpts=PTS-STARTPTS,${tempoFilter(tempo)}[m];` +
        `[0:a]atrim=start=${middleEnd}:end=${sourceSeconds},asetpts=PTS-STARTPTS[o];` +
        `[i][m][o]concat=n=3:v=0:a=1,apad,atrim=duration=${targetSeconds}[a]`;
    } else {
      const sampleRate = 48000;
      const samples = Math.max(1, Math.floor(middleSeconds * sampleRate));
      filter = `[0:a]aresample=${sampleRate},atrim=start=0:end=${middleEnd},asetpts=PTS-STARTPTS[i];` +
        `[0:a]aresample=${sampleRate},atrim=start=${middleStart}:end=${middleEnd},asetpts=PTS-STARTPTS,aloop=loop=-1:size=${samples}:start=0,atrim=duration=${repeatSeconds},asetpts=PTS-STARTPTS[m];` +
        `[0:a]aresample=${sampleRate},atrim=start=${middleEnd}:end=${sourceSeconds},asetpts=PTS-STARTPTS[o];` +
        `[i][m][o]concat=n=3:v=0:a=1,apad,atrim=duration=${targetSeconds}[a]`;
    }
  }
  const fade = Math.min(0.7, targetSeconds / 10);
  filter += `;[a]afade=t=out:st=${(targetSeconds - fade).toFixed(4)}:d=${fade.toFixed(4)}[out]`;
  await runFile('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', source, '-filter_complex', filter,
    '-map', '[out]', '-vn', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-t', String(targetSeconds), destination],
  { maxBuffer: 4 * 1024 * 1024, timeout: 180_000 });
}

async function add(input, rawSlug, rawName) {
  const slug = validateSlug(rawSlug);
  const displayName = validateName(rawName);
  const source = await realpath(input);
  if (!(await stat(source)).isFile()) throw new Error('Input must be a local video file.');
  const studio = path.join(root, 'studio');
  const locks = path.join(studio, '.add-locks');
  await mkdir(locks, { recursive: true });
  const lock = path.join(locks, slug);
  await mkdir(lock); // Atomic per slug. A second process stops before analysis or writing.
  const created = [];
  const reference = path.join(studio, 'references', slug);
  const catalogLock = path.join(locks, '.catalog');
  let analyzed = false;
  let registered = false;
  let catalogLocked = false;
  let staging;
  try {
    await preflight(root, slug);
    await runFile(process.execPath, [path.join(root, 'scripts/analyze.mjs'), source, slug], { cwd: root, maxBuffer: 8 * 1024 * 1024, timeout: 600_000 });
    analyzed = true;
    const meta = JSON.parse(await readFile(path.join(reference, 'source.json'), 'utf8'));
    const rawSeconds = Number(meta.durationSeconds);
    if (!Number.isFinite(rawSeconds) || rawSeconds < 1) throw new Error('A video must be at least one second long.');
    if (!['portrait', 'landscape', 'square'].includes(meta.orientation)) throw new Error('Analyzer returned an invalid orientation.');
    if (meta.slug !== slug) throw new Error('Analyzer returned a mismatched slug.');
    const seconds = Math.round(Math.min(60, rawSeconds) * 30) / 30;
    const cuts = Array.isArray(meta.sceneCutsSeconds) ? meta.sceneCutsSeconds
      .filter(n => typeof n === 'number' && Number.isFinite(n) && n > 0 && n < seconds)
      .sort((a, b) => a - b) : [];
    const hasAudio = meta.hasAudio === true;
    if (hasAudio && meta.audioFile !== 'audio.m4a') throw new Error('Analyzer did not provide its expected local audio file.');
    staging = await mkdtemp(path.join(studio, `.add-${slug}-`));
    const template = `import { makeRecipe } from '../recipe';\n\nexport const template = makeRecipe(${JSON.stringify(slug)}, ${JSON.stringify({ seconds, landscape: meta.orientation === 'landscape', cuts, music: hasAudio })});\n`;
    const stagedTemplate = path.join(staging, `${slug}.ts`);
    await writeFile(stagedTemplate, template, { flag: 'wx' });
    const destinations = [[stagedTemplate, path.join(root, 'src/templates/local', `${slug}.ts`)]];
    if (hasAudio) {
      const audio = path.join(reference, 'audio.m4a');
      if (!(await stat(audio)).isFile()) throw new Error('Analyzer audio file is missing.');
      for (const name of names) {
        const targetSeconds = name === 'base' ? seconds : Number(name);
        const stagedAudio = path.join(staging, `${slug}${name === 'base' ? '' : `-${name}`}.m4a`);
        await encodeAudio(audio, stagedAudio, rawSeconds, targetSeconds);
        destinations.push([stagedAudio, path.join(root, 'public/audio', path.basename(stagedAudio))]);
      }
    }
    await mkdir(catalogLock);
    catalogLocked = true;
    await preflight(root, slug, true); // Files or IDs may have arrived while FFmpeg was running.
    for (const [from, to] of destinations) {
      await copyFile(from, to, constants.COPYFILE_EXCL);
      created.push(to);
    }
    await runFile(process.execPath, [path.join(root, 'scripts/catalog.mjs'), slug, displayName], { cwd: root, maxBuffer: 8 * 1024 * 1024 });
    registered = true;
    process.stdout.write(`Added ${displayName} (${slug}) from ${source}\n`);
    process.stdout.write(`Analysis: ${path.join(reference, 'report.md')}\n`);
  } finally {
    if (!registered) {
      for (const file of created) await rm(file, { force: true });
      if (analyzed) await rm(reference, { recursive: true, force: true });
    }
    if (staging) await rm(staging, { recursive: true, force: true });
    if (catalogLocked) await rm(catalogLock, { recursive: true, force: true });
    await rm(lock, { recursive: true, force: true });
  }
}

try {
  if (process.argv.length !== 5) throw new Error('Usage: node scripts/add.mjs <local-video> <slug> <display-name>');
  else await add(process.argv[2], process.argv[3], process.argv[4]);
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
