#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { root } from './config.mjs';

const output = execFileSync('git', ['worktree', 'list', '--porcelain'], { cwd: root, encoding: 'utf8' });
for (const line of output.split('\n').filter(line => line.startsWith('worktree '))) {
  const directory = line.slice(9);
  let ports = 'default 3210/4317';
  try {
    const value = JSON.parse(await readFile(path.join(directory, 'work/workspace.json'), 'utf8'));
    ports = `${value.studioPort}/${value.e2ePort}`;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  console.log(`${directory}\t${ports}`);
}
