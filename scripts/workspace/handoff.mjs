#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { constants } from 'node:fs';
import { copyFile, lstat, mkdir, readdir, realpath, rm } from 'node:fs/promises';
import path from 'node:path';
import { root } from './config.mjs';
import { validateName } from './create.mjs';

const [slug, name] = process.argv.slice(2);
if (process.argv.length !== 4 || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(slug ?? '') || slug.length > 64) throw Error('Usage: handoff.mjs <slug> <target-name>');
if (name !== 'main') validateName(name);
const worktrees = execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd: root, encoding: 'utf8' })
  .split('\n').filter(line => line.startsWith('worktree ')).map(line => line.slice(9));
const gitDir = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'],
  { cwd: root, encoding: 'utf8' }).trim();
const mainRoot = path.dirname(gitDir);
const targetRoot = name === 'main' ? mainRoot : worktrees.find(directory => path.basename(directory) === name);
if (!targetRoot || !worktrees.includes(targetRoot) || targetRoot === root || await realpath(targetRoot) !== targetRoot) throw Error('Target must be another registered worktree.');

async function filesUnder(directory) {
  const stat = await lstat(directory);
  if (!stat.isDirectory() || stat.isSymbolicLink() || await realpath(directory) !== directory) throw Error('Reference directory cannot be a link.');
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) throw Error('Reference cannot contain links.');
    if (entry.isDirectory()) files.push(...await filesUnder(file));
    else if (entry.isFile()) files.push(file);
    else throw Error('Reference contains an unsupported file.');
  }
  return files;
}

async function safeParent(directory) {
  try {
    const stat = await lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink() || await realpath(directory) !== directory) throw Error('Destination parent cannot be a link.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await safeParent(path.dirname(directory));
  }
}
const sourceRef = path.join(root, 'studio/references', slug);
let refs = [];
try { refs = await filesUnder(sourceRef); }
catch (error) { if (error.code !== 'ENOENT') throw error; }
if (refs.length && await realpath(sourceRef) !== sourceRef) throw Error('Reference path cannot cross a link.');
const audioRoot = path.join(root, 'public/audio');
if (await realpath(audioRoot) !== audioRoot) throw Error('Audio directory cannot be a link.');
const audio = [];
if (await realpath(path.join(root, 'public/audio')) !== path.join(root, 'public/audio')) throw Error('Audio path cannot cross a link.');
for (const entry of await readdir(audioRoot, { withFileTypes: true })) {
  if (![`${slug}.m4a`, `${slug}-30.m4a`, `${slug}-45.m4a`, `${slug}-60.m4a`].includes(entry.name)) continue;
  if (!entry.isFile() || entry.isSymbolicLink()) throw Error('Audio must be a regular file.');
  audio.push(path.join(audioRoot, entry.name));
}
if (!refs.length && !audio.length) throw Error('No private files found for slug.');
const pairs = [
  ...refs.map(file => [file, path.join(targetRoot, 'studio/references', slug, path.relative(sourceRef, file))]),
  ...audio.map(file => [file, path.join(targetRoot, 'public/audio', path.basename(file))]),
];
for (const [, target] of pairs) {
  await safeParent(path.dirname(target));
  try { await lstat(target); throw Error(`Target already exists: ${target}`); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}
const created = [];
try {
  for (const [source, target] of pairs) {
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(source, target, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
    created.push(target);
  }
  console.log(JSON.stringify({ slug, targetRoot, files: created.length }));
} catch (error) {
  for (const file of created) await rm(file, { force: true });
  throw error;
}
