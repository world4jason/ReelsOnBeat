import type { NextConfig } from 'next';
import { buildSync } from 'esbuild';
import { existsSync, readdirSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';

const audioRoot = join(process.cwd(), 'public/audio');
const audioFiles = existsSync(audioRoot)
  ? readdirSync(audioRoot, { recursive: true })
    .filter((entry): entry is string => typeof entry === 'string' && entry.endsWith('.m4a'))
    .map(entry => relative(audioRoot, join(audioRoot, entry)).split(sep).join('/'))
  : [];

const photoWorkerCode = process.env.NODE_ENV === 'production'
  ? buildSync({
    entryPoints: [join(process.cwd(), 'src/media/photo-worker.ts')],
    bundle: true,
    format: 'iife',
    minify: true,
    platform: 'browser',
    target: 'es2020',
    write: false,
  }).outputFiles[0]!.text
  : '';

const nextConfig: NextConfig = {
  output: 'export',
  env: {
    NEXT_PUBLIC_AUDIO_FILES: JSON.stringify(audioFiles),
    NEXT_PUBLIC_PHOTO_WORKER_CODE: photoWorkerCode,
  },
  devIndicators: false,
  reactStrictMode: true,
  ...(process.env.NODE_ENV !== 'production' ? {
    async headers() {
      const id = createHash('sha256').update(realpathSync(process.cwd())).digest('hex');
      return [{ source: '/:path*', headers: [{ key: 'X-ReelsOnBeat-Workspace', value: id }] }];
    },
  } : {}),
  // Stops `next dev` from writing AGENTS.md into the repository.
  agentRules: false,
  // With a root layout per language, the 404 page has none to sit in.
  experimental: { agentUpgrade: false, globalNotFound: true },
};

export default nextConfig;
