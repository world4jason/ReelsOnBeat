import type { NextConfig } from 'next';
import { existsSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const audioRoot = join(process.cwd(), 'public/audio');
const audioFiles = existsSync(audioRoot)
  ? readdirSync(audioRoot, { recursive: true })
    .filter((entry): entry is string => typeof entry === 'string' && entry.endsWith('.m4a'))
    .map(entry => relative(audioRoot, join(audioRoot, entry)).split(sep).join('/'))
  : [];

const nextConfig: NextConfig = {
  output: 'export',
  env: { NEXT_PUBLIC_AUDIO_FILES: JSON.stringify(audioFiles) },
  devIndicators: false,
  reactStrictMode: true,
  // Stops `next dev` from writing AGENTS.md into the repository.
  agentRules: false,
  // With a root layout per language, the 404 page has none to sit in.
  experimental: { agentUpgrade: false, globalNotFound: true },
};

export default nextConfig;
