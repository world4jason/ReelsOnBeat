import { spawnSync } from 'node:child_process';

// A release without these would silently stop the site's statistics.
for (const name of ['NEXT_PUBLIC_USAGE_STATS', 'NEXT_PUBLIC_CF_ANALYTICS_TOKEN']) {
  if (!process.env[name]) throw Error(`${name} is missing from .env.private. See docs/deploy.md.`);
}
process.exit(spawnSync('npm', ['run', 'build'], { stdio: 'inherit' }).status ?? 1);
