import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { mediaCapacity } from '../src/templates/media-capacity.ts';
import { mediaUsage } from '../src/templates/media-usage.ts';
import { minimumMedia } from '../src/templates/media-requirements.ts';
import { templates } from '../src/templates/registry.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';
import { renderedTimeline } from '../src/ui/screens/timeline-model.ts';

const id = 'dtmf-grid';
const adjustment = initialState.adjustments[id];
function cut(count, videoAt = -1) {
  const sample = sampleScene(id, 'zh-Hant');
  const scene = editorScene({
    ...sample,
    photos: Array.from({ length: count }, (_, index) => ({
      ...sample.photos[0], id: String(index + 1),
      ...(index + 1 === videoAt ? { samples: 120, videoSeconds: 4 } : {}),
    })),
  }, adjustment);
  const template = editorTemplate(templates[id], scene);
  const at = frame => template.assetsAt(frame, scene).map(item => Number(item.id));
  return { scene, template, frames: template.frames(count), at };
}

// Frame, then every visible layer from back to front, measured on the reference.
const storyboard = [
  [0, [1, 2, 3, 4, 5, 6, 7, 8, 9]], [6, [1, 2, 3, 4, 5, 6, 7, 8, 9]],
  [7, [1]], [17, [1]], [18, [1, 2]], [33, [1, 2, 3]], [50, [1, 2, 3, 4]],
  [66, [1, 2, 3, 4, 5]], [82, [1, 2, 3, 4, 5, 6]], [96, [1, 2, 3, 4, 5, 6, 7]],
  [115, [1, 2, 3, 4, 5, 6, 7, 8]], [130, [1, 2, 3, 4, 5, 6, 7, 8, 9]], [146, [1, 2, 3, 4, 5, 6, 7, 8, 9]],
  [147, [10]], [162, [10, 11]], [178, [10, 11, 12]], [194, [10, 11, 12, 13]],
  [210, [10, 11, 12, 13, 14]], [227, [10, 11, 12, 13]], [243, [10, 11, 12]], [259, [10, 11]], [275, [10]],
  [291, [15]], [299, [15, 16]], [307, [15, 16, 17]], [315, [15, 16, 17, 18]], [323, [15, 16, 17, 18, 19]],
  [331, [15, 16, 17, 18, 19, 20]], [339, [15, 16, 17, 18, 19, 20, 21]], [346, [15, 16, 17, 18, 19, 20, 21]],
  [347, [22]], [386, [22]], [387, [23]], [452, [23]], [453, [24]], [517, [24]], [518, [25]], [568, [25]],
];
const native = cut(25);
assert.equal(minimumMedia(id), 25, 'the reference has 25 replaceable positions');
assert.equal(native.frames, 569);
for (const [frame, expected] of storyboard) assert.deepEqual(native.at(frame), expected, `reference frame ${frame}`);

const capacity = mediaCapacity(id, adjustment);
let previousFrames = 0;
for (let count = 1; count <= capacity; count++) {
  const { frames, at, scene, template } = cut(count);
  assert.ok(frames > previousFrames && frames <= 1800, `${count} items must lengthen the cut, got ${frames}`);
  previousFrames = frames;
  let highest = 0;
  for (let frame = 7; frame < frames; frame++) for (const item of at(frame)) {
    assert.ok(item <= highest + 1, `${count} items: ${item} skips ahead of ${highest + 1} at ${frame}`);
    highest = Math.max(highest, item);
  }
  assert.equal(highest, count, `${count} items must all appear`);
  const usage = mediaUsage(template, scene, renderedTimeline(template, scene));
  assert.equal(usage.repeats, 0, `${count} items must never replay`);
  if (count >= 25) assert.deepEqual(at(frames - 1), [count], 'the last item owns the closing fade');
}
assert.equal(cut(capacity).frames, 1800);
assert.equal(cut(capacity + 1).frames, 1800);
assert.deepEqual(cut(capacity + 1).at(1799), [capacity]);

// A clip starts at its own cut and plays at source speed.
const clip = cut(25, 23);
const sampleAt = frame => clip.template.assetsAt(frame, clip.scene)[0].sample;
assert.equal(sampleAt(387), 0);
assert.equal(sampleAt(417), 30);

// The opening is a still of the finished grid, frozen at reference frame 142.
for (let slot = 1; slot <= 9; slot++) {
  const opener = cut(25, slot);
  const sample = frame => opener.template.assetsAt(frame, opener.scene).find(item => item.id === String(slot))?.sample;
  const start = storyboard.find(([frame, items]) => frame >= 7 && items.includes(slot))[0];
  for (let frame = 0; frame < 7; frame++) assert.equal(sample(frame), Math.min(119, 142 - start), `slot ${slot} is frozen at ${frame}`);
  assert.equal(sample(start), 0, `slot ${slot} plays from its first frame`);
  const drawn = [];
  const ctx = new Proxy({}, { get: (_, key) => key === 'globalAlpha' ? 1 : () => {}, set: () => true });
  opener.template.draw(ctx, 3, opener.scene, (item, tier, requested) => { if (item === String(slot)) drawn.push(requested); });
  assert.deepEqual(drawn, [sample(3)], `slot ${slot} draws the sample it requests`);
}
console.log(id, { minimum: 25, capacity });
