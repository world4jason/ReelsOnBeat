/**
 * Renders the crayon art into `public/art/`. A development step: the site ships the WebP files, never the live
 * SVG filters. Run it with `bun run art` after changing `scripts/art/generator.js`; it needs Playwright's
 * Chromium and `cwebp` (`brew install webp`).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const root = join(import.meta.dirname, '..');
const out = join(root, 'public', 'art');
const work = mkdtempSync(join(tmpdir(), 'art-'));
mkdirSync(out, { recursive: true });

// Grainy strokes compress badly, so the large pieces take a lower quality that the eye does not catch.
const QUALITY: Record<string, number> = {
  logo: 90, check: 90, ring: 85, grain: 40,
  'desk-meadow-left': 48, 'desk-meadow-right': 48, 'desk-grass': 48,
  // Whole-card scenes: heavier than the other template drawings at the same quality.
  'tpl-nest': 40, 'tpl-pile': 44, 'tpl-sticker': 44, 'tpl-portal': 45, 'tpl-mosaic': 45,
};
// Low alpha quality shows a soft glow as rings.
const SMOOTH_ALPHA = ['moon', 'desk-moon'];
// Sharp lines beside sharp type, and the wide page draws them larger than their size: three times, not twice.
const scaleOf = (name: string) => (name.startsWith('tpl-') || name === 'corners' ? 3 : 2);

const browser = await chromium.launch();
try {
  const open = async (deviceScaleFactor: number) => {
    const page = await browser.newPage({ viewport: { width: 1940, height: 700 }, deviceScaleFactor });
    await page.setContent('<style>html,body{margin:0;background:transparent}#root{display:inline-block}</style><div id="root"></div>');
    await page.addScriptTag({ path: join(root, 'scripts', 'art', 'generator.js') });
    return page;
  };
  const pages = new Map([[2, await open(2)], [3, await open(3)]]);
  const names = await pages.get(2)!.evaluate<string[]>('Object.keys(PIECES)');
  let total = 0;
  for (const name of names) {
    const page = pages.get(scaleOf(name))!;
    await page.evaluate(`document.getElementById('root').innerHTML = pieceSvg(${JSON.stringify(name)})`);
    const png = join(work, `${name}.png`);
    const webp = join(out, `${name}.webp`);
    writeFileSync(png, await page.locator('#root > svg').screenshot({ omitBackground: true }));
    const q = String(QUALITY[name] ?? 62);
    const alpha = SMOOTH_ALPHA.includes(name) ? '100' : q;
    execFileSync('cwebp', ['-quiet', '-q', q, '-alpha_q', alpha, '-m', '6', '-sharp_yuv', png, '-o', webp]);
    const size = statSync(webp).size;
    total += size;
    console.log(`${name.padEnd(20)} ${(size / 1024).toFixed(1).padStart(7)} KB`);
  }
  console.log(`${'all'.padEnd(20)} ${(total / 1024).toFixed(1).padStart(7)} KB`);
} finally {
  await browser.close();
  rmSync(work, { recursive: true, force: true });
}
