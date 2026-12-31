import { enterQueue } from './queue.mjs';

if (!process.argv.includes('--list')) await enterQueue('playwright');
process.argv.splice(2, 0, 'test');
await import('@playwright/test/cli');
