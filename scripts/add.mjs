#!/usr/bin/env node
/** Add a local video as a reusable draft template. All subprocesses receive argv arrays. */
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { copyFile, lstat, mkdir, mkdtemp, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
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
  const catalog = JSON.parse(await readFile(path.join(project, 'src/templates/local/catalog.json'), 'utf8'));
  const retired = JSON.parse(await readFile(path.join(project, 'src/templates/local/retired.json'), 'utf8'));
  if (Object.hasOwn(catalog, slug) || Object.hasOwn(retired, slug)) throw new Error(`Template “${slug}” already exists in the catalog.`);
  const ids = await readFile(path.join(project, 'src/core/template-ids.ts'), 'utf8');
  if (ids.includes(`'${slug}'`) || ids.includes(`"${slug}"`)) throw new Error(`Template “${slug}” is a built-in ID.`);
  const files = [
    path.join(project, 'src/templates', `${slug}.ts`),
    path.join(project, 'src/templates/local', `${slug}.ts`),
    path.join(project, 'src/templates/local', slug),
    ...(analyzedReference ? [] : [path.join(project, 'studio/references', slug)]),
    ...names.map(name => path.join(project, 'public/audio', `${slug}${name === 'base' ? '' : `-${name}`}.m4a`)),
  ];
  for (const file of files) if (await exists(file)) throw new Error(`Refusing to overwrite ${file}`);
}

async function encodeAudio(source, destination, seconds) {
  const fade = Math.min(0.7, seconds / 10);
  const filter = `atrim=duration=${seconds},asetpts=PTS-STARTPTS,afade=t=out:st=${seconds - fade}:d=${fade}`;
  await runFile('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', source, '-map', '0:a:0',
    '-af', filter, '-vn', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', destination],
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
  const db = new DatabaseSync(path.join(locks, `${slug}.sqlite`));
  try { db.exec('PRAGMA busy_timeout=30000'); db.exec('BEGIN IMMEDIATE'); }
  catch (error) { db.close(); throw error; } // Separate database per slug keeps other analyses independent.
  const created = [];
  const reference = path.join(studio, 'references', slug);
  let published = false;
  let registered = false;
  let staging;
  try {
    if (await exists(reference)) {
      const previous = JSON.parse(await readFile(path.join(reference, 'source.json'), 'utf8'));
      if (previous.sourcePath !== source) throw new Error('Existing analysis belongs to a different video.');
      await preflight(root, slug, true);
    } else {
      await preflight(root, slug);
      await runFile(process.execPath, [path.join(root, 'scripts/analyze.mjs'), source, slug], { cwd: root, maxBuffer: 8 * 1024 * 1024, timeout: 600_000 });
    }
    const meta = JSON.parse(await readFile(path.join(reference, 'source.json'), 'utf8'));
    const rawSeconds = Number(meta.durationSeconds);
    if (!Number.isFinite(rawSeconds) || rawSeconds < 1) throw new Error('A video must be at least one second long.');
    if (!['portrait', 'landscape', 'square'].includes(meta.orientation)) throw new Error('Analyzer returned an invalid orientation.');
    if (meta.slug !== slug) throw new Error('Analyzer returned a mismatched slug.');
    const seconds = Math.round(rawSeconds * 30) / 30;
    const cuts = Array.isArray(meta.sceneCutsSeconds) ? meta.sceneCutsSeconds
      .filter(n => typeof n === 'number' && Number.isFinite(n) && n > 0 && n < seconds)
      .sort((a, b) => a - b) : [];
    const hasAudio = meta.hasAudio === true;
    const audioSeconds = Number(meta.audio?.durationSeconds ?? rawSeconds);
    const sourceCount = Math.min(187, Math.max(6, new Set(cuts.map(t => Math.round(t * 30))).size + 1));
    if (hasAudio && meta.audioFile !== 'audio.m4a') throw new Error('Analyzer did not provide its expected local audio file.');
    staging = await mkdtemp(path.join(studio, `.add-${slug}-`));
    const template = `import { makeRecipe } from '../../recipe';\n\nexport const template = makeRecipe(${JSON.stringify(slug)}, ${JSON.stringify({ seconds, landscape: meta.orientation === 'landscape', cuts, music: hasAudio })});\n`;
    const stagedFolder = path.join(staging, slug);
    await mkdir(stagedFolder);
    await writeFile(path.join(stagedFolder, 'template.ts'), template, { flag: 'wx' });
    await writeFile(path.join(stagedFolder, 'manifest.json'), JSON.stringify({
      version: 1, id: slug, name: displayName, orientation: meta.orientation,
      originalFrames: Math.round(seconds * 30), durations: ['original', '30', '45', '60'],
      music: hasAudio,
      sourceCount,
      musicCoverage: hasAudio ? 'partial' : 'none',
      durationPolicy: 'fixed',
      fixedCount: sourceCount,
      copy: {}, editableCopy: {},
    }, null, 2) + '\n', { flag: 'wx' });
    const destinations = [];
    if (hasAudio) {
      const audio = path.join(reference, 'audio.m4a');
      if (!(await stat(audio)).isFile()) throw new Error('Analyzer audio file is missing.');
      for (const name of names) {
        const targetSeconds = name === 'base' ? seconds : name === '60' ? Math.max(60, seconds) : Number(name);
        if (name !== 'base' && targetSeconds > audioSeconds + 0.05) continue;
        const stagedAudio = path.join(staging, `${slug}${name === 'base' ? '' : `-${name}`}.m4a`);
        await encodeAudio(audio, stagedAudio, targetSeconds);
        destinations.push([stagedAudio, path.join(root, 'public/audio', path.basename(stagedAudio))]);
      }
    }
    await preflight(root, slug, true); // Files or IDs may have arrived while FFmpeg was running.
    for (const [from, to] of destinations) {
      await copyFile(from, to, constants.COPYFILE_EXCL);
      created.push(to);
    }
    await rename(stagedFolder, path.join(root, 'src/templates/local', slug));
    published = true;
    await runFile(process.execPath, [path.join(root, 'scripts/catalog.mjs')], { cwd: root, maxBuffer: 8 * 1024 * 1024 });
    registered = true;
    process.stdout.write('Fixed source length and photo count. A verified complete soundtrack may allow extension for references under 60 seconds.\n');
    process.stdout.write(`Added ${displayName} (${slug}) from ${source}\n`);
    process.stdout.write(`Analysis: ${path.join(reference, 'report.md')}\n`);
  } finally {
    // Analysis and published files remain available for a safe catalog retry.
    if (published && !registered) process.stdout.write(`Draft retained at src/templates/local/${slug}/; retry: node scripts/catalog.mjs\n`);
    if (!published && created.length) for (const file of created) await rm(file, { force: true });
    if (staging) await rm(staging, { recursive: true, force: true });
    db.exec('ROLLBACK');
    db.close();
  }
}

try {
  if (process.argv.length !== 5) throw new Error('Usage: node scripts/add.mjs <local-video> <slug> <display-name>');
  else await add(process.argv[2], process.argv[3], process.argv[4]);
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
