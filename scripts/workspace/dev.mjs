import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';
import { root, workspaceConfig } from './config.mjs';

const { studioPort } = workspaceConfig();
execFileSync(process.execPath, [path.join(root, 'scripts/catalog.mjs')], { cwd: root, stdio: 'inherit' });
const watcher = spawn(process.execPath, [path.join(root, 'scripts/catalog.mjs'), '--watch'],
  { cwd: root, stdio: 'inherit' });
const child = spawn(path.join(root, 'node_modules/.bin/next'),
  ['dev', '--hostname', '127.0.0.1', '--port', String(studioPort)],
  { cwd: root, env: { ...process.env, STUDIO_PORT: String(studioPort), NEXT_TELEMETRY_DISABLED: '1' }, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { child.kill(signal); watcher.kill(signal); });
child.on('exit', (code, signal) => { watcher.kill(); process.exitCode = code ?? (signal ? 1 : 0); });
watcher.on('exit', () => { if (child.exitCode === null) child.kill(); });
