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

// Added items go in on the beat before the tower shot, and the last two items always close the cut.
const { extendReference, referenceCadences, referencePhotoCapacity } = await import('../src/templates/reference-extension.ts');
for (const vertical of [tall, stretch]) {
  const cadence = referenceCadences[vertical.id];
  const capacity = referencePhotoCapacity(cadence, 1044);
  for (let count = slots; count <= capacity; count++) {
    const longer = { ...scene, photos: Array.from({ length: count }, (_, index) => ({ ...base.photos[0], id: String(index + 1) })) };
    const cut = extendReference(vertical, longer, cadence);
    const frames = cut.frames(count);
    const shown = Array.from({ length: frames }, (_, frame) => cut.assetsAt(frame, longer).map(asset => Number(asset.id)));
    assert.equal(new Set(shown.flat()).size, count, `${vertical.id} uses all ${count} items`);
    assert.ok(frames <= 1800);
    const order = shown.slice(199).flat();
    assert.ok(order.every((id, index) => !index || id === order[index - 1] || id === order[index - 1] + 1), 'items stay in order');
    assert.deepEqual(shown.at(-1), [count], 'the last item closes the cut');
    for (let index = 0; index <= count - slots; index++) {
      assert.deepEqual(shown[784 + Math.round(index * 28.8)], [37 + index], `${count} items, added cut ${index}`);
    }
  }
  assert.equal(capacity, 64);
}
console.log('osaka-neon vertical extensions passed (38-64 items)');
