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
assert.equal(capacity, 92);
const full = cut(capacity);
assert.equal(full.frames, 1890);
const reveals = [3,14,22,31,47,55,63,71,79,88,96,104,113,121,121];
for (const [i, f] of reveals.entries()) {
  assert.ok(full.at(f).includes(i + 1));
  if (f > 3) assert.ok(!full.at(f - 1).includes(i + 1));
}
assert.deepEqual(full.at(13), [1]);
assert.deepEqual(full.at(28), [1,2,3]);
assert.deepEqual(full.at(112), range(1,12));
assert.deepEqual(full.at(126), range(1,15));
assert.deepEqual(full.at(185), range(1,15).filter(slot => slot !== 4));
// Middle of each reference state, then every visible item from back to front.
const storyboard = [
  [195, [16]], [212, [16, 17]], [236, [16, 17, 18]], [262, [16, 18, 19]], [279, [18, 19, 20]],
  [302, [21]], [318, [21, 22]], [334, [22, 23]], [346, [23, 24]], [351, [24]], [377, [25]],
  [395, [26]], [546, [35]],
  [563, [36]], [580, [36, 37]], [596, [36, 37, 38]], [612, [36, 37, 38, 39]],
  [628, [40]], [678, [43]],
  [695, [44]], [712, [44, 45]], [729, [44, 45, 46]], [746, [44, 45, 46, 47]],
  [762, range(44, 48)], [779, range(44, 50)], [795, range(44, 52)],
  [811, [53]], [928, [60]],
  [945, [61]], [961, [61, 62]], [978, [61, 62, 63]], [995, [61, 62, 64]], [1011, [61, 64, 65]], [1028, [64, 65, 66]],
  [1045, [67]], [1362, [86]],
  [1390, [87]], [1417, [87, 88]], [1450, [87, 88, 89]], [1590, [87, 88, 90]], [1870, [90, 91, 92]],
];
for (const [source, expected] of storyboard)
  assert.deepEqual(full.at(source).sort((a, b) => a - b), expected, `reference frame ${source}`);

// The reported reference frame, 23.66 s, has two of the nine cells filled.
assert.deepEqual(full.at(710), [44, 45]);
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
    if (frame < 186) continue;
    if (main.has(item)) continue;
    assert.ok(!last || item === last % count + 1, `${count} items: ${item} follows ${last} at ${frame}`);
    last = item;
    main.add(item);
  }
  assert.equal(all.size, count, `${count} items must all appear`);
}
assert.deepEqual(cut(capacity + 2).template.paced, { used: capacity, clipped: true });

// A video never changes the 92-slot storyboard or pushes the ending later.
const stillScene = cut(14).scene;
const mixed = cut(14, { 11: 4 });
const stillPlan = planPhotoDump(stillScene.photos);
const mixedPlan = planPhotoDump(mixed.scene.photos);
assert.equal(mixed.frames, 1890);
assert.equal(mixedPlan.total, 1890);
assert.deepEqual(mixedPlan.cells, stillPlan.cells, 'video duration does not extend or shift any beat');
assert.equal(mixed.template.paced.used, 14);

const filmMixed = cut(92, { 88: 4 });
const filmPlan = planPhotoDump(filmMixed.scene.photos);
assert.equal(filmMixed.template.paced.used, 92);
const videoStart = filmPlan.cells[88 - 16].start;
assert.equal(videoStart, 1404);
const sampleAt = frame => filmMixed.template.assetsAt(frame, filmMixed.scene).find(request => request.id === '88')?.sample;
assert.equal(sampleAt(videoStart), 0);
assert.equal(sampleAt(videoStart + 30), 30);
assert.equal(sampleAt(videoStart + 119), 119);
assert.equal(sampleAt(videoStart + 120), 119, 'a short source freezes in its fixed slot instead of stretching the schedule');
// Native 30 fps presentation frames from the reference. Verify actual asset
// boundaries, including the two pairs in the nine-panel reveal.
const starts = [
  186,204,220,253,270, 286,303,320,335,353,
  387,403,420,438,454,473,489,504,520,537,
  555,571,587,604,620,637,653,670,687,703,720,737,753,770,770,787,787,
  803,820,837,855,871,886,903,921,936,953,970,987,1003,1019,
  1036,1054,1069,1087,1103,1120,1137,1154,1170,1187,1203,1219,1236,1253,1269,1287,1303,1320,1336,1354,
  1378,1404,1429,1481,1599,1733,
];
assert.equal(starts.length, 77);
for (const [i, frame] of starts.entries()) {
  assert.ok(!full.at(frame - 1).includes(16 + i));
  assert.ok(full.at(frame).includes(16 + i), 'missing cue ' + frame);
}
assert.deepEqual(full.at(1036), [67, 64]);
assert.deepEqual(full.at(1037), [67]);
for (const [id, first] of [[90,1481], [91,1599], [92,1733]]) {
  const mixed = cut(92, { [id]: 4 });
  for (const offset of [0, 30, 119]) {
    assert.equal(mixed.template.assetsAt(first + offset, mixed.scene).find(asset => +asset.id === id)?.sample, offset);
  }
}
// A clip that fills several visible cells is one moment. With a small set the
// loop puts the same item in overlapping cards and grid cells.
for (const count of [6, 9, 14]) {
  const clips = Object.fromEntries(range(1, count).map(item => [item, 4]));
  const { scene, template } = cut(count, clips);
  for (let frame = 0; frame < 1890; frame++) {
    const seen = new Map();
    for (const { id: item, sample } of template.assetsAt(frame, scene)) {
      assert.ok(!seen.has(item) || seen.get(item) === sample,
        `${count} clips: ${item} shows samples ${seen.get(item)} and ${sample} at ${frame}`);
      seen.set(item, sample);
    }
  }
}

// Opacity measured on the reference, 4, 8 and 12 frames into each fade.
// Cells rising from black start slower than a dissolve between two pictures.
// The tolerance is about one frame of the fade.
const alphaAt = (frame, slot) => {
  const drawn = [];
  const ctx = new Proxy({ globalAlpha: 1 }, {
    get: (target, key) => key in target ? target[key] : key === 'save' ? () => { target.kept = target.globalAlpha; }
      : key === 'restore' ? () => { target.globalAlpha = target.kept; }
      : key === 'drawImage' ? source => drawn.push([source, target.globalAlpha]) : () => {},
    set: (target, key, value) => { target[key] = value; return true; },
  });
  full.template.draw(ctx, frame, full.scene, item => item);
  return drawn.find(([item]) => Number(item) === slot)?.[1];
};
for (const [slot, start, measured] of [
  [21, 286, [.15, .38, .67]],
  [36, 555, [.23, .51, .84]], [38, 587, [.24, .56, .86]],
  [44, 687, [.24, .53, .85]], [48, 753, [.22, .51, .82]], [51, 787, [.23, .52, .84]],
  [87, 1378, [.18, .46, .79]], [88, 1404, [.22, .51, .81]], [89, 1429, [.21, .50, .82]],
  [23, 320, [.26, .56, .87]], [24, 335, [.28, .57, .85]], [25, 353, [.28, .58, .84]],
]) for (const [i, expected] of measured.entries()) {
  const frame = start + 4 * (i + 1);
  const actual = alphaAt(frame, slot);
  assert.ok(Math.abs(actual - expected) <= .08, `slot ${slot} opacity at ${frame}: ${actual}, reference ${expected}`);
}
console.log(id, { capacity, frames: full.frames });
