import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { mediaCapacity } from '../src/templates/media-capacity.ts';
import { minimumMedia } from '../src/templates/media-requirements.ts';
import { templates } from '../src/templates/registry.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';
import { planPhotoDump } from '../src/templates/local/photo-dump-schedule.ts';

const id = 'photo-dump';
const adjustment = initialState.adjustments[id];
function cut(count, clips = {}) {
  const sample = sampleScene(id, 'zh-Hant');
  const scene = editorScene({
    ...sample,
    photos: Array.from({ length: count }, (_, index) => ({
      ...sample.photos[0], id: String(index + 1),
      ...(clips[index + 1] ? { samples: clips[index + 1] * 30, videoSeconds: clips[index + 1] } : {}),
    })),
  }, adjustment);
  const template = editorTemplate(templates[id], scene);
  const at = frame => template.assetsAt(frame, scene).map(item => Number(item.id));
  return { scene, template, frames: template.frames(count), at };
}
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);

// Reference frames stay on the native 63-second, 108 BPM soundtrack.
const capacity = mediaCapacity(id, adjustment);
assert.equal(capacity, 89);
const full = cut(capacity);
assert.equal(full.frames, 1890);
// Middle of each reference state, then every visible item from back to front.
const storyboard = [
  [195, [13]], [212, [13, 14]], [236, [13, 14, 15]], [262, [13, 15, 16]], [279, [15, 16, 17]],
  [302, [18]], [318, [18, 19]], [334, [19, 20]], [351, [20, 21]], [377, [22]],
  [395, [23]], [546, [32]],
  [563, [33]], [580, [33, 34]], [596, [33, 34, 35]], [612, [33, 34, 35, 36]],
  [628, [37]], [678, [40]],
  [695, [41]], [712, [41, 42]], [729, [41, 42, 43]], [746, [41, 42, 43, 44]],
  [762, range(41, 45)], [779, range(41, 47)], [795, range(41, 49)],
  [811, [50]], [928, [57]],
  [945, [58]], [961, [58, 59]], [978, [58, 59, 60]], [995, [58, 59, 61]], [1011, [58, 61, 62]], [1028, [61, 62, 63]],
  [1045, [64]], [1362, [83]],
  [1390, [84]], [1417, [84, 85]], [1450, [84, 85, 86]], [1590, [84, 85, 87]], [1870, [87, 88, 89]],
];
for (const [source, expected] of storyboard)
  assert.deepEqual(full.at(source).sort((a, b) => a - b), expected, `reference frame ${source}`);

// The reported reference frame, 23.66 s, has two of the nine cells filled.
assert.deepEqual(full.at(710), [41, 42]);
assert.ok(cut(minimumMedia(id)).frames >= 450, 'the smallest set still runs 15 seconds');

let previous = 0;
for (let count = minimumMedia(id); count <= capacity; count++) {
  const { frames, at } = cut(count);
  assert.equal(frames, 1890, `${count} items keep the native soundtrack length`);
  assert.ok(frames >= previous - 20, `${count} items: ${frames} frames after ${previous}`);
  previous = frames;
  const main = new Set(), all = new Set();
  let last = 0;
  for (let frame = 0; frame < frames; frame++) for (const item of at(frame)) {
    all.add(item);
    if (frame < 184) continue;
    if (main.has(item)) continue;
    assert.ok(!last || item === last + 1, `${count} items: ${item} follows ${last} at ${frame}`);
    last = item;
    main.add(item);
  }
  assert.equal(all.size, count, `${count} items must all appear`);
}
assert.deepEqual(cut(capacity + 2).template.paced, { used: capacity, clipped: true });

// A video never changes the 89-slot storyboard or pushes the ending later.
const stillScene = cut(14).scene;
const mixed = cut(14, { 11: 4 });
const stillPlan = planPhotoDump(stillScene.photos);
const mixedPlan = planPhotoDump(mixed.scene.photos);
assert.equal(mixed.frames, 1890);
assert.equal(mixedPlan.total, 1890);
assert.deepEqual(mixedPlan.blocks, stillPlan.blocks, 'video duration does not extend or shift any beat');
assert.equal(mixed.template.paced.used, 14);

const filmMixed = cut(89, { 85: 4 });
const filmPlan = planPhotoDump(filmMixed.scene.photos);
assert.equal(filmMixed.template.paced.used, 89);
const longVideoCell = filmPlan.blocks.flatMap(block => block.cells.map((cell, index) => ({ block, cell, slot: block.first + index })))
  .find(({ block, cell, slot }) => slot % 89 === 84 &&
    (cell.until === undefined ? block.end : block.start + Math.round(cell.until * 50 / 3)) -
      Math.round(block.start + cell.beat * 50 / 3) >= 120);
assert.ok(longVideoCell, 'the mixed fixture includes a full four-second slot for the video');
const videoStart = Math.round(longVideoCell.block.start + longVideoCell.cell.beat * 50 / 3);
const sampleAt = frame => filmMixed.template.assetsAt(frame, filmMixed.scene).find(request => request.id === '85')?.sample;
assert.equal(sampleAt(videoStart), 0);
assert.equal(sampleAt(videoStart + 30), 30);
assert.equal(sampleAt(videoStart + 119), 119);
assert.equal(sampleAt(videoStart + 120), 119, 'a short source freezes in its fixed slot instead of stretching the schedule');
console.log(id, { capacity, frames: full.frames });
