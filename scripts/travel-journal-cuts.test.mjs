import assert from 'node:assert/strict';
import { editorTemplate, photoCapacity } from '../src/templates/editor-template.ts';
import { mediaCapacity } from '../src/templates/media-capacity.ts';
import { minimumMedia } from '../src/templates/media-requirements.ts';
import { templates } from '../src/templates/registry.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const id = 'travel-journal';
const template = templates[id];
const sample = sampleScene(id, 'zh-Hant');
const adjustment = initialState.adjustments[id];

function makeScene(count) {
  return editorScene({
    ...sample,
    photos: Array.from({ length: count }, (_, index) => ({
      ...sample.photos[0],
      id: `number-${index + 1}`,
      samples: 120,
    })),
  }, adjustment);
}

function activePhoto(cut, scene, frame) {
  return cut.assetsAt(frame, scene)[0]?.id;
}

assert.equal(minimumMedia(id), 26);
assert.equal(mediaCapacity(id, adjustment), 28);
assert.equal(photoCapacity(template, makeScene(28)), 28);

for (const count of [26, 27, 28]) {
  const scene = makeScene(count);
  const cut = editorTemplate(template, scene);
  assert.equal(cut.frames(count), 2058, `${count} photos must keep the source runtime`);
  const expected = count === 26
    ? ['number-18', 'number-19', 'number-20']
    : count === 27
      ? ['number-18', 'number-19', 'number-20']
      : ['number-18', 'number-19', 'number-20'];
  assert.deepEqual([
    activePhoto(cut, scene, 1297),
    activePhoto(cut, scene, 1298),
    activePhoto(cut, scene, 1367),
  ], expected, `photo cues should follow the source cuts with ${count} photos`);
  assert.equal(cut.assetsAt(1297, scene)[0].sample > 0, true);
  assert.equal(cut.assetsAt(1298, scene)[0].sample, 0);
  assert.equal(cut.assetsAt(1366, scene)[0].sample > 0, true);
  assert.equal(cut.assetsAt(1367, scene)[0].sample, 0);
  const used = new Set();
  for (let frame = 0; frame < cut.frames(count); frame++) {
    const asset = activePhoto(cut, scene, frame);
    if (asset) used.add(asset);
  }
  assert.equal(used.size, count, `each of ${count} photos must be used`);
}

console.log('travel-journal-cuts ok');
