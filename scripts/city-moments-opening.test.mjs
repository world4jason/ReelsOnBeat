import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { mediaCapacity } from '../src/templates/media-capacity.ts';
import { minimumMedia } from '../src/templates/media-requirements.ts';
import { mediaUsage } from '../src/templates/media-usage.ts';
import { templates } from '../src/templates/registry.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';
import { renderedTimeline } from '../src/ui/screens/timeline-model.ts';

const id = 'city-moments';
function cut(count, { videoAt = -1, ...change } = {}) {
  const adjustment = { ...initialState.adjustments[id], ...change };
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

// First and last frame of every layout, measured on the decoded reference.
const storyboard = [
  [0, [1, 2, 3]], [2, [1, 2, 3]], [3, []], [12, []],
  [13, [1]], [27, [1]], [28, [1, 2]], [43, [1, 2]], [44, [1, 2, 3]], [75, [1, 2, 3]],
  [76, [4]], [91, [4]], [92, [4, 5]], [107, [4, 5]], [108, [4, 5, 6]], [123, [4, 5, 6]],
  [124, [4, 5, 6, 7]], [139, [4, 5, 6, 7]], [140, [8]],
];
const minimum = minimumMedia(id);
const capacity = mediaCapacity(id, initialState.adjustments[id]);
assert.equal(minimum, 12);
assert.equal(capacity, 34);

for (const count of [minimum, 20, capacity - 1, capacity]) {
  const { at, frames, scene, template } = cut(count);
  for (const [frame, expected] of storyboard) assert.deepEqual(at(frame), expected, `${count} items, frame ${frame}`);
  let highest = 7;
  for (let frame = 140; frame < frames; frame++) {
    const [item, ...rest] = at(frame);
    assert.equal(rest.length, 0, 'the montage is full screen');
    assert.ok(item === highest || item === highest + 1, `${count} items: ${item} after ${highest} at ${frame}`);
    highest = item;
  }
  assert.equal(highest, count);
  const usage = mediaUsage(template, scene, renderedTimeline(template, scene));
  assert.deepEqual([usage.used, usage.repeats], [count, 0], 'the opening flash is not a reuse');
}
// A full set runs the native 61-second reference cut.
assert.equal(cut(capacity).frames, 1830);

// The half-screen flash bridges two real shots, never a four-frame photo.
const full = cut(capacity, { videoAt: 20 });
for (const [frame, slot] of [[346, 10], [347, 10], [348, 11], [349, 11], [410, 11], [411, 12],
  [1746, 33], [1792, 33], [1793, 34], [1829, 34]]) {
  assert.deepEqual(full.at(frame), [slot], `frame ${frame} uses photo ${slot}`);
}
const holds = new Map();
for (let frame = 140; frame < full.frames; frame++) {
  const [slot] = full.at(frame);
  holds.set(slot, (holds.get(slot) ?? 0) + 1);
}
assert.ok(Math.min(...holds.values()) >= 30, 'every full-screen slot lasts at least one second');

const ctx = new Proxy({}, {
  get: (_, key) => {
    if (key === 'globalAlpha') return 1;
    if (key === 'createLinearGradient') return () => ({ addColorStop() {} });
    return () => {};
  },
  set: () => true,
});
for (let frame = 920; frame < 983; frame++) {
  const request = full.template.assetsAt(frame, full.scene)[0];
  assert.deepEqual([request.id, request.sample], ['20', frame - 920]);
  const drawn = [];
  full.template.draw(ctx, frame, full.scene, (id, _tier, sample) => {
    drawn.push([id, sample]);
    return { width: 720, height: 1280 };
  });
  assert.deepEqual(drawn, [[request.id, request.sample]], `frame ${frame} draws its requested video sample`);
}

// Shorter cuts keep the opening on the original beats.
for (const lengthMode of ['30', '45']) {
  const { at } = cut(minimum, { lengthMode });
  for (const [frame, expected] of storyboard) assert.deepEqual(at(frame), expected, `${lengthMode} s, frame ${frame}`);
}

// Every opening clip starts at its own cut and plays at source speed.
for (const [videoAt, start] of [[1, 13], [2, 28], [3, 44], [4, 76], [5, 92], [6, 108], [7, 124], [8, 140]]) {
  const clip = cut(minimum, { videoAt });
  const sample = frame => clip.template.assetsAt(frame, clip.scene).find(item => item.id === String(videoAt)).sample;
  assert.deepEqual([sample(start), sample(start + 15)], [0, 15], `clip ${videoAt}`);
}
console.log(id, { minimum, capacity });
