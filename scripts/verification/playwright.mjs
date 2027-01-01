import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { classify } from './classify.mjs';
import { enterQueue } from './queue.mjs';

const args = process.argv.slice(2);
const files = Object.fromEntries(readdirSync('e2e').filter(name => name.endsWith('.pw.ts'))
  .map(name => [resolve('e2e', name), readFileSync(join('e2e', name), 'utf8')]));
const { background } = classify(args, files);
if (!args.includes('--list')) await enterQueue('playwright', { kind: 'light', background });

// A broken build fails every test, some only after their full timeout, while other checkouts wait.
const has = name => args.some(arg => arg === name || arg.startsWith(name + '='));
const limits = process.env.CI ? [] : [
  ...(has('--max-failures') || has('-x') ? [] : ['--max-failures=5']),
  ...(classify(args, files, true).kind === 'light' && !has('--timeout') ? ['--timeout=45000'] : []),
];
process.argv.splice(2, 0, 'test', ...limits);
await import('@playwright/test/cli');
