import { defineConfig, devices } from '@playwright/test';
import { readFileSync } from 'node:fs';

// Set E2E_PORT to run beside another checkout; the `preview` script reads the same variable.
let configuredPort = 4317;
try { configuredPort = JSON.parse(readFileSync('work/workspace.json', 'utf8')).e2ePort; }
catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
const port = Number(process.env.E2E_PORT ?? configuredPort);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid E2E_PORT.');
const url = `http://127.0.0.1:${port}`;
// Set by GitHub Actions. A run on your own machine is not changed by what depends on it.
const ci = !!process.env.CI;

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.pw.ts',
  timeout: 120_000,
  // One test at a time on a machine: two exports at once time out. `fullyParallel` lets `--shard` split the suite by
  // test, so every test must run alone and in any order.
  workers: 1,
  fullyParallel: true,
  forbidOnly: ci,
  // The hosted Intel Mac that runs WebKit takes several times longer to prepare photos than a developer's Mac. A
  // wait written into a test keeps its own length.
  expect: { timeout: ci ? 15_000 : 5_000 },
  // In CI a missing reference picture fails the test, and none is written.
  updateSnapshots: ci ? 'none' : 'missing',
  reporter: ci ? [['list'], ['html', { open: 'never' }], ['json', { outputFile: 'test-results/results.json' }]] : 'list',
  // Preview playback is a core journey. Reduced motion is exercised separately in adjustments.pw.ts.
  use: {
    baseURL: url,
    contextOptions: { reducedMotion: 'no-preference' },
    ...(ci && { trace: 'retain-on-failure', screenshot: 'only-on-failure' }),
  },
  projects: [
    { name: 'chromium', use: { ...devices['Pixel 7'] } },
    {
      name: 'webkit',
      use: { ...devices['iPhone 13'] },
      // The CI Mac draws edges in WebKit a little differently, so it has its own reference pictures. See AGENTS.md.
      ...(ci && { snapshotPathTemplate: '{snapshotDir}/{testFileDir}/{testFileName}-snapshots/{arg}{-projectName}-ci{-snapshotSuffix}{ext}' }),
    },
  ],
  webServer: {
    command: 'bun run preview',
    url,
    env: { WRANGLER_SEND_METRICS: 'false' },
    reuseExistingServer: false,
  },
});
