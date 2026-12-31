import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { mediaCapacity } from '../src/templates/media-capacity.ts';
import { minimumMedia } from '../src/templates/media-requirements.ts';
import { templates } from '../src/templates/registry.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const id = 'travel-2025';
assert.equal(minimumMedia(id), 9);
assert.equal(mediaCapacity(id, initialState.adjustments[id]), 43);

function runCut(count, videos = {}) {
  const sample = sampleScene(id, 'zh-Hant');
  const scene = editorScene({
    ...sample,
    photos: Array.from({ length: count }, (_, i) => ({
      ...sample.photos[0],
      id: String(i + 1),
      ...(videos[i + 1] ? { samples: Math.round(videos[i + 1] * 30), videoSeconds: videos[i + 1] } : {}),
    })),
  }, initialState.adjustments[id]);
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

// Minimum 9 items: opening tiles use photos 1..5, main montage runs cleanly.
const min9 = runCut(9);
assert.equal(min9.firstSeen.size, 9);
assert.deepEqual(min9.cut.assetsAt(0, min9.scene).map(r => r.id), ['1']);
assert.deepEqual(min9.cut.assetsAt(57, min9.scene).map(r => r.id), ['1', '2']);
assert.deepEqual(min9.cut.assetsAt(62, min9.scene).map(r => r.id), ['1', '2', '3']);
assert.deepEqual(min9.cut.assetsAt(69, min9.scene).map(r => r.id), ['1', '2', '3', '4']);
assert.deepEqual(min9.cut.assetsAt(75, min9.scene).map(r => r.id), ['1', '2', '3', '4', '5']);
assert.deepEqual(min9.cut.assetsAt(118, min9.scene).map(r => r.id), ['1']);
assert.deepEqual(min9.cut.assetsAt(120, min9.scene).map(r => r.id), ['1']);

// Native 31 items & capacity 43 items
const mid31 = runCut(31);
assert.equal(mid31.firstSeen.size, 31);

const cap43 = runCut(43);
assert.equal(cap43.frames, 1800);
assert.equal(cap43.cut.paced?.used, 43);
assert.equal(cap43.firstSeen.size, 43);
// Transitions must overlap outgoing + incoming assets at key reference/encore transitions
let transitions = 0;
for (let f = 120; f < cap43.frames; f++) {
  if (cap43.cut.assetsAt(f, cap43.scene).length === 2) transitions++;
}
assert.ok(transitions > 80, `expected >80 transition frames across 60s cut, got ${transitions}`);

// Mixed video items: ensure video samples advance monotonically on their shots
const mixed = runCut(25, { 1: 3, 6: 3, 15: 3 });
assert.equal(mixed.firstSeen.size, 25);
for (const vid of ['6', '15']) {
  const samples = [];
  for (let f = 120; f < mixed.frames; f++) {
    const req = mixed.cut.assetsAt(f, mixed.scene).find(r => r.id === vid);
    if (req?.sample !== undefined) samples.push(req.sample);
  }
  assert.ok(samples.length > 20, `video ${vid} should play for >20 frames`);
  assert.ok(samples.at(-1) > samples[0], `video ${vid} sample should advance`);
}

console.log('travel-2025-effects ok', {
  min9Frames: min9.frames,
  mid31Frames: mid31.frames,
  cap43Frames: cap43.frames,
  transitions,
});
