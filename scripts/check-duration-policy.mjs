// Exercise the real catalog reader without adding a test template to the user's library.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { discover } from './catalog-data.mjs';

const root = mkdtempSync(join(tmpdir(), 'reelsonbeat-duration-'));
try {
  const local = join(root, 'src/templates/local');
  const folder = join(local, 'test-cut');
  mkdirSync(folder, { recursive: true });
  mkdirSync(join(root, 'src/core'));
  writeFileSync(join(root, 'src/core/template-ids.ts'), '');
  for (const name of ['catalog', 'retired']) writeFileSync(join(local, name + '.json'), '{}');
  writeFileSync(join(folder, 'template.ts'), '');
  const load = overrides => {
    writeFileSync(join(folder, 'manifest.json'), JSON.stringify({
      id: 'test-cut', name: 'Test', version: 1, orientation: 'portrait',
      durations: ['original', '30', '45', '60'], originalFrames: 1799,
      sourceCount: 12, music: true, musicCoverage: 'full', durationPolicy: 'extendable',
      ...overrides,
    }));
    return discover(root).templates[0];
  };
  assert.equal(load({}).sourceCount, 12);
  for (const originalFrames of [1800, 1920]) {
    assert.throws(() => load({ originalFrames }), /test-cut/);
    assert.equal(load({ originalFrames, durationPolicy: 'fixed', fixedCount: 12 }).fixedCount, 12);
  }
  for (const musicCoverage of ['none', 'partial', undefined]) {
    assert.throws(() => load({ musicCoverage }), /test-cut/);
  }
  assert.throws(() => load({ music: false }), /test-cut/);
  assert.throws(() => load({ durationPolicy: 'fixed', fixedCount: 13 }), /test-cut/);
  assert.equal(load({ durationPolicy: 'fixed', fixedCount: 12, musicCoverage: 'partial' }).fixedCount, 12);
  console.log('Catalog duration policy passed at 1799, 1800 and 1920 frames.');
} finally {
  rmSync(root, { recursive: true, force: true });
}
