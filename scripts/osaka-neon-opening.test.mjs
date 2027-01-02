import assert from 'node:assert/strict';
import { slots, template } from '../src/templates/local/osaka-neon.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const base = sampleScene('osaka-neon', 'zh-Hant');
const scene = {
  ...base,
  photos: Array.from({ length: slots }, (_, index) => ({ ...base.photos[0], id: String(index + 1) })),
};
const idsAt = frame => template.assetsAt(frame, scene).map(asset => Number(asset.id)).sort((a, b) => a - b);

// Output frames at 30 fps; the reference cuts at 25 fps frames 20, 42, 65, 67 ... 125.
const checks = [
  [0, [1]], [23, [1]], [24, [2]], [49, [2]], [50, [3]], [77, [3]],
  [78, [4]], [79, [4]], [80, [4, 5]], [88, [4, 5, 6]], [90, [4, 5, 6, 7]], [96, [4, 5, 6, 7, 8]],
  [97, [4, 5, 6, 7, 8, 9]], [107, [5, 6, 7, 8, 9]], [108, [6, 7, 8, 9, 10]],
  [113, [7, 8, 9, 10, 11]], [116, [8, 9, 10, 11, 12]], [121, [8, 9, 10, 11, 12]],
  [122, [5, 6, 7]], [136, [5, 6, 7]], [137, [8, 9, 10]], [149, [8, 9, 10]],
  [150, [13]], [198, [13]], [199, [14]], [1043, [slots]],
];
for (const [frame, expected] of checks) assert.deepEqual(idsAt(frame), expected, `osaka-neon F${frame}`);
assert.equal(new Set(Array.from({ length: 1044 }, (_, frame) => idsAt(frame)).flat()).size, slots, 'every item is used');
for (let count = 1; count < slots; count++) {
  const end = template.partialFrames(count);
  for (let frame = 0; frame < end; frame++) assert.ok(idsAt(frame).every(id => id <= count), `${count} items at F${frame}`);
}
console.log(`osaka-neon opening passed (${checks.length} frames)`);

// The vertical cuts keep the landscape schedule, so each item appears on the same frames.
const { template: tall } = await import('../src/templates/local/osaka-neon-tall/template.ts');
const { template: stretch } = await import('../src/templates/local/osaka-neon-stretch/template.ts');
for (const vertical of [tall, stretch]) {
  assert.deepEqual(vertical.stage, { width: 1080, height: 1920 }, `${vertical.id} stage`);
  assert.equal(vertical.frames(slots), template.frames(slots), `${vertical.id} length`);
  for (let frame = 0; frame < 1044; frame++) {
    assert.deepEqual(vertical.assetsAt(frame, scene), template.assetsAt(frame, scene), `${vertical.id} F${frame}`);
  }
}
console.log('osaka-neon vertical schedules passed');
