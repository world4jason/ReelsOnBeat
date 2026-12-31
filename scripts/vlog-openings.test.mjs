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

function cut(id, count, { videoAt = -1, ...change } = {}) {
  const adjustment = { ...initialState.adjustments[id], ...change };
  const sample = sampleScene(id, 'zh-Hant');
  const scene = editorScene({
    ...sample,
    photos: Array.from({ length: count }, (_, index) => ({
      ...sample.photos[0],
      id: String(index + 1),
      ...(index + 1 === videoAt ? { samples: 120, videoSeconds: 4 } : {}),
    })),
  }, adjustment);
  const template = editorTemplate(templates[id], scene);
  const at = frame => template.assetsAt(frame, scene).map(item => Number(item.id));
  return { scene, template, frames: template.frames(count), at };
}

// vlog-three: black intro -> clockwise 4-cell fill -> clockwise peel-away revealing
// full-frame photo 5 -> photo 6 -> photo 7 -> warm film-burn flash into photo 8.
const v3Minimum = minimumMedia('vlog-three');
const v3Capacity = mediaCapacity('vlog-three', initialState.adjustments['vlog-three']);
assert.equal(v3Minimum, 29);
assert.equal(v3Capacity, 51);

const v3Storyboard = [
  [0, []], [12, []],
  [13, [1]], [30, [1]],
  [31, [1, 2]], [47, [1, 2]],
  [48, [1, 2, 3]], [65, [1, 2, 3]],
  [66, [1, 2, 3, 4]], [83, [1, 2, 3, 4]],
  [84, [5, 2, 3, 4]], [101, [5, 2, 3, 4]],
  [102, [5, 3, 4]], [119, [5, 3, 4]],
  [120, [5, 4]], [136, [5, 4]],
  [137, [5]], [155, [5]],
  [156, [6]], [190, [6]],
  [191, [7]], [225, [7]],
  [226, [8]], [260, [8]],
  [261, [9]],
];

for (const count of [v3Minimum, 40, v3Capacity]) {
  const { at, frames, scene, template } = cut('vlog-three', count);
  for (const [frame, expected] of v3Storyboard) {
    assert.deepEqual(at(frame), expected, `vlog-three (${count} items) frame ${frame}`);
  }
  const usage = mediaUsage(template, scene, renderedTimeline(template, scene));
  assert.deepEqual([usage.used, usage.repeats], [count, 0], `vlog-three (${count} items) usage`);
  if (count === v3Capacity) assert.equal(frames, 1800);
}

for (const [videoAt, start] of [[1, 13], [2, 31], [3, 48], [4, 66], [5, 84], [6, 156], [7, 191], [8, 226]]) {
  const clip = cut('vlog-three', v3Minimum, { videoAt });
  const sample = frame => clip.template.assetsAt(frame, clip.scene).find(item => item.id === String(videoAt)).sample;
  assert.deepEqual([sample(start), sample(start + 15)], [0, 15], `vlog-three clip ${videoAt}`);
}

// vlog-two: black intro -> clockwise 4-cell fill including lower-left -> full-screen photo 5.
const v2Minimum = minimumMedia('vlog-two');
const v2Capacity = mediaCapacity('vlog-two', initialState.adjustments['vlog-two']);
assert.equal(v2Minimum, 10);
assert.equal(v2Capacity, 48);

const v2Storyboard = [
  [0, []], [5, []],
  [6, [1]], [14, [1]],
  [15, [1, 2]], [24, [1, 2]],
  [25, [1, 2, 3]], [33, [1, 2, 3]],
  [34, [1, 2, 3, 4]], [52, [1, 2, 3, 4]],
  [53, [5]], [81, [5]],
  [82, [6]],
];

for (const count of [v2Minimum, 25, v2Capacity]) {
  const { at, frames, scene, template } = cut('vlog-two', count);
  for (const [frame, expected] of v2Storyboard) {
    assert.deepEqual(at(frame), expected, `vlog-two (${count} items) frame ${frame}`);
  }
  const usage = mediaUsage(template, scene, renderedTimeline(template, scene));
  assert.deepEqual([usage.used, usage.repeats], [count, 0], `vlog-two (${count} items) usage`);
  if (count === v2Capacity) assert.equal(frames, 1800);
}

for (const [videoAt, start] of [[1, 6], [2, 15], [3, 25], [4, 34], [5, 53]]) {
  const clip = cut('vlog-two', v2Minimum, { videoAt });
  const sample = frame => clip.template.assetsAt(frame, clip.scene).find(item => item.id === String(videoAt)).sample;
  assert.deepEqual([sample(start), sample(start + 12)], [0, 12], `vlog-two clip ${videoAt}`);
}

console.log('vlog-openings ok', { v3Minimum, v3Capacity, v2Minimum, v2Capacity });
