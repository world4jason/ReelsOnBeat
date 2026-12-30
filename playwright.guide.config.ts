import { defineConfig, devices } from '@playwright/test';
import suite from './playwright.config';

// `bun run guide`: the pictures for docs/iphone-test.md, taken on an iPhone. Not part of the test suite.
export default defineConfig({
  ...suite,
  testDir: 'e2e/guide',
  testMatch: '**/*.guide.ts',
  projects: [{ name: 'webkit', use: { ...devices['iPhone 13'] } }],
});
