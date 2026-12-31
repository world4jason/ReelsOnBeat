import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { templates } from '../src/templates/registry.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const id = 'recap-moments';
const sample = sampleScene(id, 'zh-Hant');
const changes = [
  [0, [1]], [27, [1, 2]], [48, [1, 2, 3]], [61, [1, 2, 3, 4]],
  [82, [2, 3, 4, 5]], [116, [6]], [137, [7]],
];
for (const count of [29, 90, 28]) {
  const photos = Array.from({ length: count }, (_, i) => ({ ...sample.photos[0], id: String(i + 1) }));
  const scene = editorScene({ ...sample, photos }, initialState.adjustments[id]);
  const template = editorTemplate(templates[id], scene);
  const at = frame => template.assetsAt(frame, scene).map(item => {
    assert.equal(item.tier, 'L');
    return Number(item.id);
  }).sort((a, b) => a - b);
  const frames = template.frames(count);
  const used = new Set();
  for (let f = 0; f < frames; f++) {
    const items = at(f);
    if (f <= 137) assert.deepEqual(items, changes.findLast(([start]) => f >= start)[1], count + ' items, F' + f);
    for (const item of items) used.add(item);
  }
  assert.equal(used.size, count);
  assert.deepEqual(at(frames - 1), [count]);
  if (count >= 29) assert.equal(frames, count === 29 ? 563 : 1800);
  console.log(count, frames, used.size);
}
