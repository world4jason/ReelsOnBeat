import assert from 'node:assert/strict';
import { template } from '../src/templates/local/party-recap.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const base = sampleScene('party-recap', 'zh-Hant');
const scene = {
  ...base,
  photos: Array.from({ length: 35 }, (_, index) => ({ ...base.photos[0], id: String(index + 1) })),
};
const idsAt = frame => template.assetsAt(frame, scene).map(asset => Number(asset.id)).sort((a, b) => a - b);

const checks = [
  [0, [1, 2, 3]], [2, [1, 2, 3]],
  [3, [1]], [39, [1]], [40, [2]], [55, [2]], [59, [2]],
  [60, [1, 2, 3]], [85, [1, 2, 3]], [89, [1, 2, 3]],
  [90, [1, 2, 4]], [103, [1, 2, 4]], [104, [1, 2, 4]], [105, [5]], [119, [6]],
  [275, [16, 17]], [288, [16, 17, 18]], [300, [16, 17, 18]], [306, [16, 17, 18, 19]],
  [320, [16, 17, 18, 19, 20]], [340, [21]],
];
for (const [frame, expected] of checks) {
  assert.deepEqual(idsAt(frame), expected, `party-recap F${frame}`);
}
console.log(`party-recap opening and collage passed (${checks.length} frames)`);
