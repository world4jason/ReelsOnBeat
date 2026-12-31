import { spawn } from 'node:child_process';
import path from 'node:path';
import { root, workspaceConfig } from './config.mjs';

const { e2ePort } = workspaceConfig();
const child = spawn(path.join(root, 'node_modules/.bin/wrangler'),
  ['dev', '--port', String(e2ePort), '--ip', '127.0.0.1'],
  { cwd: root, env: { ...process.env, E2E_PORT: String(e2ePort), WRANGLER_SEND_METRICS: 'false' }, stdio: 'inherit' });
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
