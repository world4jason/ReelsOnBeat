import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const configPath = path.join(root, 'work/workspace.json');

export function validPort(value) {
  const port = Number(value);
  if (!/^\d{4,5}$/.test(String(value)) || !Number.isInteger(port) || port < 1024 || port > 65535) {
    throw Error('Workspace port must be an integer from 1024 to 65535.');
  }
  return port;
}

export function workspaceConfig() {
  let saved = {};
  try { saved = JSON.parse(readFileSync(configPath, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (!saved || Array.isArray(saved) || typeof saved !== 'object') throw Error('Invalid workspace configuration.');
  return {
    studioPort: validPort(process.env.STUDIO_PORT ?? saved.studioPort ?? 3210),
    e2ePort: validPort(process.env.E2E_PORT ?? saved.e2ePort ?? 4317),
  };
}

export function workspaceIdentity(directory = root) {
  return createHash('sha256').update(realpathSync(directory)).digest('hex');
}

export function studioUrl(port = workspaceConfig().studioPort) {
  return `http://127.0.0.1:${port}`;
}

export async function assertStudioIdentity(port = workspaceConfig().studioPort) {
  const response = await fetch(`${studioUrl(port)}/zh-tw`, { signal: AbortSignal.timeout(3000) });
  if (!response.ok || response.headers.get('x-reelsonbeat-workspace') !== workspaceIdentity()) {
    throw Error(`Port ${port} serves a different workspace or an unrecognized server.`);
  }
}
