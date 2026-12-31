#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { constants } from 'node:fs';
import { access, copyFile, lstat, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import net from 'node:net';
import path from 'node:path';
import { root, validPort } from './config.mjs';

export function validateName(name) {
  if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(name ?? '') || name.length > 48 || name === 'main') {
    throw Error('Use a lowercase workspace name with letters, digits and single hyphens.');
  }
  return name;
}

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const gitWithIndex = (index, ...args) => execFileSync('git', args,
  { cwd: root, env: { ...process.env, GIT_INDEX_FILE: index }, encoding: 'utf8' }).trim();
export function validateSnapshotPath(value) {
  if (typeof value !== 'string' || value.startsWith('-') || value.startsWith('/') || value.includes('\\') || [...value].some(char => '*?[]'.includes(char)) ||
      value.split('/').some(part => !part || part === '.' || part === '..') ||
      !/^(?:src|scripts|app|worker|e2e|docs|tools)\/.+|^(?:plan\.md|package\.json|next\.config\.ts|playwright(?:\.guide)?\.config\.ts|AGENTS\.md|README\.md|\.gitignore)$/.test(value) ||
      value.split('/').slice(0, -1).some(part => part.startsWith('.')) || /(?:^|\/)(?:studio|work|node_modules|public|\.codex|\.git)(?:\/|$)/.test(value) || /(?:^|\/)(?:\.env[^/]*|[^/]+\.(?:pem|key))$/.test(value)) {
    throw Error(`Unsafe snapshot path: ${value}`);
  }
  return value;
}

async function snapshotCommit(name, selected) {
  if (!selected.length) throw Error('--snapshot needs at least one explicit file.');
  const files = selected.map(validateSnapshotPath);
  for (const file of files) {
    let segment = root;
    for (const part of file.split('/').slice(0, -1)) {
      segment = path.join(segment, part);
      const parentStat = await lstat(segment);
      if (!parentStat.isDirectory() || parentStat.isSymbolicLink()) throw Error(`Snapshot parent must be a real directory: ${file}`);
    }
    try {
      execFileSync('git', ['check-ignore', '--stdin', '-z'], { cwd: root, input: `${file}\0`, encoding: 'utf8' });
      throw Error(`Snapshot file is ignored: ${file}`);
    } catch (error) { if (error.status !== 1) throw error; }
    try {
      const stat = await lstat(path.join(root, file));
      if (!stat.isFile() || stat.isSymbolicLink()) throw Error(`Snapshot file must be regular: ${file}`);
    } catch (error) {
      if (error.code !== 'ENOENT' || !git('--literal-pathspecs', 'ls-files', '--', file)) throw error;
    }
  }
  const directory = await mkdtemp(path.join(tmpdir(), 'rob-snapshot-'));
  const index = path.join(directory, 'index');
  try {
    gitWithIndex(index, 'read-tree', 'HEAD');
    gitWithIndex(index, '--literal-pathspecs', 'add', '-A', '--', ...files);
    const changed = gitWithIndex(index, 'diff', '--cached', '--name-only').split('\n').filter(Boolean);
    for (const file of changed) if (!files.includes(file)) throw Error('Snapshot unexpectedly changed another file.');
    const tree = gitWithIndex(index, 'write-tree');
    return git('commit-tree', tree, '-p', 'HEAD', '-m', `Workspace snapshot for ${name}`);
  } finally { await rm(directory, { recursive: true, force: true }); }
}

const exists = async (file) => { try { await access(file); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; } };

async function portAvailable(port) {
  return await new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
  });
}

async function copyAudio(source, target) {
  if (!await exists(source)) return;
  const sourceStat = await lstat(source);
  if (!sourceStat.isDirectory() || sourceStat.isSymbolicLink() || await realpath(source) !== source) throw Error('Audio source must be a real directory.');
  await mkdir(target, { recursive: true });
  for (const item of await readdir(source, { withFileTypes: true })) {
    if (item.isSymbolicLink()) throw Error('Audio source contains a symbolic link.');
    const from = path.join(source, item.name);
    const to = path.join(target, item.name);
    if (item.isDirectory()) await copyAudio(from, to);
    else if (item.isFile() && !await exists(to)) await copyFile(from, to, constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE);
  }
}

async function main() {
  const name = validateName(process.argv[2]);
  const snapshot = process.argv[3] === '--snapshot';
  if ((snapshot && process.argv.length < 5) || (!snapshot && process.argv.length !== 3))
    throw Error('Usage: node scripts/workspace/create.mjs <name> [--snapshot <explicit files...>]');
  const gitDir = git('rev-parse', '--path-format=absolute', '--git-common-dir');
  const mainRoot = path.dirname(gitDir);
  const parent = path.join(path.dirname(mainRoot), `${path.basename(mainRoot)}-worktrees`);
  await mkdir(parent, { recursive: true });
  if (await realpath(parent) !== parent) throw Error('Workspace parent must be a real directory.');
  const destination = path.join(parent, name);
  if (await exists(destination)) throw Error('Workspace already exists.');
  const db = new DatabaseSync(path.join(gitDir, 'reelsonbeat-workspace-create.sqlite'));
  let studioPort, e2ePort;
  try {
    db.exec('PRAGMA busy_timeout=30000');
    db.exec('BEGIN IMMEDIATE');
    const existing = git('worktree', 'list', '--porcelain').split('\n').filter(line => line.startsWith('worktree ')).map(line => line.slice(9));
    const used = new Set();
    for (const worktree of existing) {
      try {
        const value = JSON.parse(await readFile(path.join(worktree, 'work/workspace.json'), 'utf8'));
        used.add(validPort(value.studioPort));
        used.add(validPort(value.e2ePort));
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
    used.add(3210);
    used.add(4317);
    for (let index = 0; index < 90; index++) {
      const candidateStudio = 3211 + index;
      const candidateE2E = 4318 + index;
      if (!used.has(candidateStudio) && !used.has(candidateE2E) &&
          await portAvailable(candidateStudio) && await portAvailable(candidateE2E)) {
        studioPort = candidateStudio;
        e2ePort = candidateE2E;
        break;
      }
    }
    if (!studioPort) throw Error('No free workspace port pair found.');
    const basis = snapshot ? await snapshotCommit(name, process.argv.slice(4)) : 'HEAD';
    git('worktree', 'add', '-b', `codex/${name}`, destination, basis);
    await mkdir(path.join(destination, 'work'), { recursive: true });
    await writeFile(path.join(destination, 'work/workspace.json'), JSON.stringify({ studioPort, e2ePort }, null, 2) + '\n', { flag: 'wx' });
    db.exec('COMMIT');
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  } finally { db.close(); }
  const modules = path.join(root, 'node_modules');
  if (await exists(modules) && (await lstat(modules)).isDirectory()) {
    try { execFileSync('cp', ['-cR', modules, path.join(destination, 'node_modules')]); }
    catch {
      await rm(path.join(destination, 'node_modules'), { recursive: true, force: true });
      execFileSync('bun', ['install', '--frozen-lockfile'], { cwd: destination, stdio: 'inherit' });
    }
  } else execFileSync('bun', ['install', '--frozen-lockfile'], { cwd: destination, stdio: 'inherit' });
  await copyAudio(path.join(root, 'public/audio'), path.join(destination, 'public/audio'));
  const mcpModules = path.join(root, 'scripts/mcp/node_modules');
  const targetMcpModules = path.join(destination, 'scripts/mcp/node_modules');
  if (await exists(mcpModules) && (await lstat(mcpModules)).isDirectory()) {
    try { execFileSync('cp', ['-cR', mcpModules, targetMcpModules]); }
    catch {
      await rm(targetMcpModules, { recursive: true, force: true });
      execFileSync('npm', ['ci', '--prefix', 'scripts/mcp', '--no-audit', '--no-fund'], { cwd: destination, stdio: 'inherit' });
    }
  } else execFileSync('npm', ['ci', '--prefix', 'scripts/mcp', '--no-audit', '--no-fund'], { cwd: destination, stdio: 'inherit' });
  console.log(JSON.stringify({ name, path: destination, studioPort, e2ePort }, null, 2));
  console.log('Dependencies and local audio were copied into the new workspace.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => { console.error(error.message); process.exitCode = 1; });
}
