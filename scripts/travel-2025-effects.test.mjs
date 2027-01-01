import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { mediaCapacity } from '../src/templates/media-capacity.ts';
import { minimumMedia } from '../src/templates/media-requirements.ts';
import { templates } from '../src/templates/registry.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const id = 'travel-2025';
assert.equal(minimumMedia(id), 31);
assert.equal(mediaCapacity(id, initialState.adjustments[id]), 46);

function runCut(count, videos = {}, lengthMode) {
  const sample = sampleScene(id, 'zh-Hant');
  const scene = editorScene({
    ...sample,
    photos: Array.from({ length: count }, (_, i) => ({
      ...sample.photos[0],
      id: String(i + 1),
      ...(videos[i + 1] ? { samples: Math.round(videos[i + 1] * 30), videoSeconds: videos[i + 1] } : {}),
    })),
  }, lengthMode ? { ...initialState.adjustments[id], lengthMode } : initialState.adjustments[id]);
  if (lengthMode) scene.adjustment = { ...scene.adjustment, lengthMode };
  const cut = editorTemplate(templates[id], scene);
  const frames = cut.frames(count);
  const firstSeen = new Map();
  for (let f = 0; f < frames; f++) {
    const reqs = cut.assetsAt(f, scene);
    assert.ok(reqs.length >= 1, `frame ${f} must request at least one asset`);
    for (const req of reqs) {
      if (!firstSeen.has(req.id)) firstSeen.set(req.id, f);
    }
  }
  return { cut, scene, frames, firstSeen };
}

// A nine-item draft preview: opening tiles use photos 1..5, main montage runs cleanly.
const min9 = runCut(9);
assert.equal(min9.firstSeen.size, 9);
assert.deepEqual(min9.cut.assetsAt(0, min9.scene).map(r => r.id), ['1']);
assert.deepEqual(min9.cut.assetsAt(57, min9.scene).map(r => r.id), ['1', '2']);
assert.deepEqual(min9.cut.assetsAt(62, min9.scene).map(r => r.id), ['1', '2', '3']);
assert.deepEqual(min9.cut.assetsAt(69, min9.scene).map(r => r.id), ['1', '2', '3', '4']);
assert.deepEqual(min9.cut.assetsAt(75, min9.scene).map(r => r.id), ['1', '2', '3', '4', '5']);
assert.deepEqual(min9.cut.assetsAt(118, min9.scene).map(r => r.id), ['1']);
assert.deepEqual(min9.cut.assetsAt(120, min9.scene).map(r => r.id), ['6']);

// Native 36-item reference order, then 46-item minute capacity.
const native36 = runCut(36, {}, 'original');
assert.equal(native36.frames, 1184);
assert.equal(native36.firstSeen.size, 36);
assert.deepEqual([...native36.firstSeen.keys()], Array.from({ length: 36 }, (_, i) => String(i + 1)));

const cap46 = runCut(46);
assert.equal(cap46.frames, 1800);
assert.equal(cap46.cut.paced?.used, 46);
assert.equal(cap46.firstSeen.size, 46);
assert.deepEqual([...cap46.firstSeen.keys()], Array.from({ length: 46 }, (_, i) => String(i + 1)));
assert.deepEqual(cap46.cut.assetsAt(120, cap46.scene).map(r => r.id), ['6']);

function visibleRuns(cut) {
  const seen = new Map();
  for (let f = 120; f < cut.frames; f++) {
    for (const { id: asset } of cut.cut.assetsAt(f, cut.scene)) {
      if (!seen.has(asset)) seen.set(asset, []);
      const runs = seen.get(asset);
      if (!runs.length || f > runs.at(-1)[1] + 1) runs.push([f, f]);
      else runs.at(-1)[1] = f;
    }
  }
  return seen;
}
const capRuns = visibleRuns(cap46);
const mainIds = [...capRuns.keys()].map(Number).sort((a, b) => a - b);
assert.deepEqual(mainIds, Array.from({ length: 41 }, (_, i) => i + 6));
const shortCueHolds = mainIds.slice(0, -1).map(media => {
  const [start, end] = capRuns.get(String(media))[0];
  return { media, start, end, frames: end - start + 1 };
});
for (const cutPoint of [728, 1283]) {
  const nearby = shortCueHolds.filter(({ start, end }) => start <= cutPoint + 16 && end >= cutPoint - 47);
  assert.ok(nearby.length, `a full-length shot must cover the skipped cue near ${cutPoint}`);
  assert.ok(nearby.every(({ frames }) => frames >= 29),
    `photos near skipped cue ${cutPoint} must not flash for less than a beat: ${JSON.stringify(nearby)}`);
}

// Native 31 items & capacity 46 items
const mid31 = runCut(31);
assert.equal(mid31.firstSeen.size, 31);

const cap46Again = runCut(46);
assert.equal(cap46Again.frames, 1800);
assert.equal(cap46Again.cut.paced?.used, 46);
assert.equal(cap46Again.firstSeen.size, 46);
// Transitions must overlap outgoing + incoming assets at key reference/encore transitions
let transitions = 0;
for (let f = 120; f < cap46Again.frames; f++) {
  if (cap46Again.cut.assetsAt(f, cap46Again.scene).length === 2) transitions++;
}
assert.ok(transitions > 80, `expected >80 transition frames across 60s cut, got ${transitions}`);

// Mixed video items: ensure video samples advance monotonically on their shots
const mixed = runCut(25, { 1: 3, 6: 3, 15: 3 });
assert.equal(mixed.firstSeen.size, 25);
for (const vid of ['6', '15']) {
  const runs = [];
  for (let f = 120; f < mixed.frames; f++) {
    const req = mixed.cut.assetsAt(f, mixed.scene).find(r => r.id === vid);
    if (req?.sample === undefined) continue;
    if (!runs.length || f > runs.at(-1).at(-1).frame + 1) runs.push([]);
    runs.at(-1).push({ frame: f, sample: req.sample });
  }
  assert.ok(runs.some(run => run.length > 20), `video ${vid} should play for >20 contiguous frames`);
  for (const run of runs) {
    for (let index = 1; index < run.length; index++)
      assert.ok(run[index].sample >= run[index - 1].sample, `video ${vid} sample must not rewind`);
  }
  assert.ok(runs.some(run => run.at(-1).sample > run[0].sample), `video ${vid} sample should advance`);
}

console.log('travel-2025-effects ok', {
  min9Frames: min9.frames,
  mid31Frames: mid31.frames,
  cap46Frames: cap46.frames,
  transitions,
});
