import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { startable } from './verification/admission.mjs';
import { classify } from './verification/classify.mjs';

const t = (id, kind, started = 0, background = 0) => ({ id, kind, started, background, task: 'playwright', root: `/${id}` });
const ids = (...tickets) => startable(tickets);

assert.deepEqual(ids(t(1, 'export'), t(2, 'export')), [1], 'one export at a time');
assert.deepEqual(ids(t(1, 'export', 1), t(2, 'export'), t(3, 'light')), [3], 'a light run passes a waiting export');
assert.deepEqual(ids(t(1, 'light', 1), t(2, 'light', 1), t(3, 'light', 1), t(4, 'light')), [], 'three runs at most');
assert.deepEqual(ids(t(1, 'light', 1), t(2, 'light', 1), t(3, 'export'), t(4, 'light')), [3], 'a freed slot goes to the oldest');
assert.deepEqual(ids(t(1, 'light', 1), t(2, 'solo'), t(3, 'light')), [], 'nothing overtakes a waiting measurement');
assert.deepEqual(ids(t(1, 'solo', 1), t(2, 'light')), [], 'a measurement runs alone');
assert.deepEqual(ids(t(1, 'solo'), t(2, 'light')), [1]);
assert.deepEqual(ids(t(1, 'export', 0, 1), t(2, 'export')), [2], 'the whole suite waits for shorter work');
assert.deepEqual(ids(t(1, 'export', 0, 1)), [1]);
assert.deepEqual(ids(t(1, 'light', 1), { ...t(2, 'light'), root: '/1' }, t(3, 'light')), [3], 'one checkout has one test port');
assert.deepEqual(ids({ ...t(1, 'light', 1), task: 'sample' }, { ...t(2, 'light'), root: '/1' }), [2]);
// Checkouts made before this change store no kind and start only at the head of the queue.
assert.deepEqual(ids(t(1, null), t(2, 'export'), t(3, 'light')), [1, 3], 'an old head counts as a running export');
assert.deepEqual(ids(t(1, 'export', 0, 1), t(2, null)), [1], 'no reordering that would deadlock an old checkout');

const files = { '/w/title-fonts/e2e/a.pw.ts': 'plain', '/w/title-fonts/e2e/b.pw.ts': "page.waitForEvent('download')", '/w/title-fonts/e2e/pages.pw.ts': 'plain' };
assert.deepEqual(classify([], files), { kind: 'export', background: true });
assert.deepEqual(classify(['--project=chromium'], files), { kind: 'export', background: true });
assert.deepEqual(classify(['a.pw', '--max-failures=0'], files), { kind: 'light', background: false });
assert.deepEqual(classify(['a.pw'], files), { kind: 'light', background: false });
assert.deepEqual(classify(['e2e/(a|pages)\\.pw\\.ts$'], files), { kind: 'light', background: false });
assert.deepEqual(classify(['e2e/a.pw.ts:12'], files), { kind: 'light', background: false });
assert.deepEqual(classify(['b.pw', 'pages'], files), { kind: 'export', background: false });
assert.deepEqual(classify(['title-fonts'], files), { kind: 'export', background: true }, 'a filter that names the checkout selects everything');
assert.deepEqual(classify(['nothing-matches'], files), { kind: 'export', background: false });
assert.deepEqual(classify(['-c', 'playwright.guide.config.ts'], files), { kind: 'export', background: false });
assert.deepEqual(classify(['a.pw', '-g', 'title'], files), { kind: 'export', background: false }, 'an unknown shape is treated as an export');
const actual = Object.fromEntries(['edit', 'desktop-export', 'studio-nav'].map(name => {
  const path = 'e2e/' + name + '.pw.ts';
  return [path, readFileSync(new URL('../' + path, import.meta.url), 'utf8')];
}));
assert.equal(classify(['e2e/edit.pw.ts:59', 'e2e/studio-nav.pw.ts:32'], actual).kind, 'light');
assert.equal(classify(['e2e/edit.pw.ts', 'e2e/desktop-export.pw.ts'], actual).kind, 'export');
const turn = (id, root, served) => ({ ...t(id, 'export'), root, served, rotation: 1 });
const batch = [turn(2, 'A', 1), turn(3, 'A', 1), turn(4, 'B', 0), turn(5, 'C', 0)];
assert.deepEqual(ids(...batch), [4]);
assert.deepEqual(ids(...batch, t(6, 'export')), [2], 'older clients still see FIFO');
assert.deepEqual(ids(batch[0], { ...t(3, 'solo'), rotation: 1 }, batch[2]), [2]);
const mixed = { ...files, 'mixed.pw.ts': [
  "test('ui', async ({page}) => {", '  await page.title();', '});',
  "test('encode', async ({page}) => {", "  await page.waitForEvent('download');", '});',
].join('\n') };
assert.equal(classify(['mixed.pw.ts:1'], mixed).kind, 'light');
assert.equal(classify(['mixed.pw.ts:4'], mixed).kind, 'export');
assert.equal(classify(['mixed.pw.ts:1', 'mixed.pw.ts:4'], mixed).kind, 'export');
assert.equal(classify(['mixed.pw.ts:1'], mixed, true).kind, 'export', 'keep existing timeout');
const sample = (id, started = 0) => ({ ...t(id, 'export', started), task: 'sample', rotation: 2, served: 0 });
const parallel = (...tickets) => startable(tickets, { parallelSamples: true });
assert.deepEqual(parallel(sample(1), sample(2), sample(3), t(4, 'light')), [1, 2, 4]);
assert.deepEqual(parallel(sample(1, 1), { ...sample(2), root: '/1' }, sample(3)), [3]);
assert.deepEqual(parallel(sample(1, 1), t(2, 'export'), sample(3)), []);
assert.deepEqual(parallel(t(1, 'export', 1), sample(2)), []);
assert.deepEqual(parallel({ ...sample(1, 1), rotation: 1 }, sample(2)), []);
assert.deepEqual(parallel(sample(1, 1), t(2, 'solo'), sample(3)), []);
assert.deepEqual(ids(sample(1), sample(2)), [1], 'unknown or elevated pressure');
assert.deepEqual(ids(sample(1, 1), sample(2, 1), sample(3)), []);
console.log('verification queue ok');
