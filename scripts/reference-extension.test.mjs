import assert from 'node:assert/strict';
import { extendReference, planReferenceExtension, referenceCadences, referencePhotoCapacity } from '../src/templates/reference-extension.ts';
import { editorTemplate, photoCapacity } from '../src/templates/editor-template.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { templates } from '../src/templates/registry.ts';
import { mediaCapacity } from '../src/templates/media-capacity.ts';
import { fixedMusicPhotoCount } from '../src/templates/fixed-music.ts';
import { minimumMedia } from '../src/templates/media-requirements.ts';

const photo = (id, overrides = {}) => ({ id, aspect: 1, caption: '', cutout: false, ...overrides });
const cadence = { slots: 3, step: 60 };

const atMinimum = planReferenceExtension(cadence, 300, [photo('a'), photo('b'), photo('c')]);
assert.equal(atMinimum.frames, 300);
assert.equal(atMinimum.used, 3);
assert.equal(atMinimum.clipped, false);

const oneExtra = planReferenceExtension(cadence, 300, [photo('a'), photo('b'), photo('c'), photo('d')]);
assert.equal(oneExtra.frames, 360);
assert.equal(oneExtra.used, 4);

const maxCount = referencePhotoCapacity(cadence, 300);
const atLimit = planReferenceExtension(cadence, 300,
  Array.from({ length: maxCount + 2 }, (_, index) => photo(String(index))));
assert.equal(atLimit.frames, 1800);
assert.equal(atLimit.used, maxCount);
assert.equal(atLimit.fixed, false);

const fixedLong = planReferenceExtension(cadence, 2058,
  [photo('a'), photo('b'), photo('c'), photo('d')]);
assert.equal(fixedLong.frames, 2058);
assert.equal(fixedLong.used, 3);
assert.equal(fixedLong.fixed, true);

const clipPlan = planReferenceExtension(cadence, 300,
  [photo('a'), photo('b'), photo('c'), photo('clip', { samples: 120, videoSeconds: 4 })]);
assert.equal(clipPlan.frames, 420);
assert.equal(clipPlan.used, 4);

const fakeTemplate = {
  id: 'shibuya-night',
  frames: () => 300,
  durationFor: () => 10,
  assetsAt(frame, scene) {
    const slot = frame < 100 ? 0 : frame < 200 ? 1 : 2;
    const item = scene.photos[slot];
    const sample = item?.samples
      ? Math.min(item.samples - 1, Math.floor(Math.max(0, frame - slot * 100) / 100 * item.samples))
      : undefined;
    return item ? [{ id: item.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }] : [];
  },
  draw(_ctx, frame, scene, get) {
    const slot = frame < 100 ? 0 : frame < 200 ? 1 : 2;
    const item = scene.photos[slot];
    if (item) get(item.id, 'L');
  },
};
const wrapped = extendReference(fakeTemplate, {
  templateId: 'shibuya-night', title: '', subtitle: '', photos: [photo('a'), photo('b'), photo('c'), photo('d')],
  seed: 1, strings: { outro: '', months: [] }, fontStack: 'sans-serif',
}, cadence);
assert.equal(wrapped.frames(4), 360);
assert.equal(wrapped.assetsAt(330, {
  templateId: 'shibuya-night', title: '', subtitle: '', photos: [photo('a'), photo('b'), photo('c'), photo('d')],
  seed: 1, strings: { outro: '', months: [] }, fontStack: 'sans-serif',
})[0]?.id, 'd');
const clipScene = {
  templateId: 'shibuya-night', title: '', subtitle: '',
  photos: [photo('a'), photo('b'), photo('c'), photo('clip', { samples: 120, videoSeconds: 4 })],
  seed: 1, strings: { outro: '', months: [] }, fontStack: 'sans-serif',
};
const clipWrapped = extendReference(fakeTemplate, clipScene, cadence);
assert.equal(clipWrapped.frames(4), 420);
assert.equal(clipWrapped.assetsAt(300, clipScene)[0]?.sample, 0);
assert.ok(clipWrapped.assetsAt(360, clipScene)[0]?.sample >= 59);
assert.equal(clipWrapped.assetsAt(419, clipScene)[0]?.sample, 119);

// Counts whose native run differs from the cadence's slot count.
// recap-moments: 29 source positions; 28-item drafts merge the last two shots.
// travel-journal: 28 source shots; 26 and 27 items merge neighbouring shots.
const nativeRanges = { 'recap-moments': [28, 29], 'travel-journal': [26, 28] };

for (const [id, reference] of Object.entries(referenceCadences)) {
  const base = templates[id];
  const makeScene = count => ({
    templateId: id,
    title: 'Test',
    subtitle: '',
    photos: Array.from({ length: count }, (_, index) => photo(`${id}-${index}`)),
    seed: 1,
    strings: { outro: '', months: [] },
    fontStack: 'Arial, sans-serif',
  });
  const exact = editorScene(makeScene(reference.slots));
  assert.equal(exact.adjustment.lengthMode, 'original', `${id} at native slots should keep original mode`);
  const fixedCount = fixedMusicPhotoCount(id, exact.adjustment.variant);
  if (fixedCount !== undefined) {
    assert.equal(fixedCount, reference.slots, `${id} keeps its fixed source count`);
    assert.equal(mediaCapacity(id), fixedCount, `${id} add button cap stays fixed to the source count`);
    const extra = editorScene(makeScene(fixedCount + 1));
    const fixedCut = editorTemplate(base, extra);
    assert.equal(extra.photos.length, fixedCount, `${id} drops additions beyond its fixed source count`);
    assert.equal(fixedCut.frames(fixedCount + 1), base.frames(fixedCount), `${id} does not stretch past its original runtime`);
    continue;
  }
  const [nativeMinimum, nativeMaximum] = nativeRanges[id] ?? [reference.slots, reference.slots];
  const capacity = Math.max(nativeMaximum, referencePhotoCapacity(reference, base.frames(reference.slots)));
  assert.equal(minimumMedia(id), nativeMaximum, `${id} needs every photo of its native run`);
  assert.equal(photoCapacity(base, exact), capacity);
  assert.equal(mediaCapacity(id), capacity, `${id} add button cap matches the 60s schedule`);

  for (let count = nativeMinimum; count <= nativeMaximum; count++) {
    const scene = editorScene(makeScene(count));
    const cut = editorTemplate(base, scene);
    assert.equal(cut.frames(count), base.frames(reference.slots), `${id} keeps its native duration with ${count} items`);
    const shown = new Set();
    for (let frame = 0; frame < cut.frames(count); frame++) {
      const requests = cut.assetsAt(frame, scene);
      if (nativeRanges[id]) assert.ok(requests.length, `${id} has no blank frame ${frame} with ${count} items`);
      for (const request of requests) shown.add(request.id);
    }
    assert.deepEqual(shown, new Set(scene.photos.map(item => item.id)), `${id} shows all ${count} items`);
  }

  const partialCount = nativeMinimum - 1;
  const partial = editorScene(makeScene(partialCount));
  const partialCut = editorTemplate(base, partial);
  assert.ok(partialCut.frames(partialCount) < base.frames(reference.slots), `${id} partial preview ends after filled slots`);
  const filledIds = new Set(partial.photos.map(item => item.id));
  for (let frame = 0; frame < partialCut.frames(partialCount); frame++) {
    assert.ok(partialCut.assetsAt(frame, partial).every(request => filledIds.has(request.id)), `${id} partial preview does not request blank slots`);
  }

  const added = editorScene(makeScene(nativeMaximum + 1));
  const cut = editorTemplate(base, added);
  if (base.frames(reference.slots) >= 1800) {
    assert.equal(added.adjustment.lengthMode, 'original', `${id} is longer than one minute`);
    assert.equal(cut.frames(nativeMaximum + 1), base.frames(reference.slots), `${id} keeps full native duration`);
    const shown = new Set();
    for (let frame = 0; frame < cut.frames(nativeMaximum + 1); frame++) {
      for (const request of cut.assetsAt(frame, added)) shown.add(request.id);
    }
    assert.equal(shown.size, nativeMaximum, `${id} does not add beyond its fixed capacity`);
    if (cut.paced) assert.equal(cut.paced.used, nativeMaximum);
    assert.equal(photoCapacity(base, added), nativeMaximum);
  } else {
    assert.equal(added.adjustment.lengthMode, 'minute', `${id} should enter paced extension above native slots`);
    assert.equal(cut.frames(reference.slots + 1), base.frames(reference.slots) + Math.round(reference.step));
    assert.equal(cut.paced.used, reference.slots + 1);
    assert.ok(cut.assetsAt(base.frames(reference.slots), added)
      .some(request => request.id === added.photos[reference.slots].id), `${id} shows the added item in its appended beat`);
  }
}

// New source-recipe templates keep the authored timing for their minimum and
// land on the shared 60-second export ceiling after their final added beat.
for (const id of ['osaka-neon', 'osaka-neon-tall', 'osaka-neon-stretch', 'flight-abc', 'tokyo-flash']) {
  const base = templates[id];
  const reference = referenceCadences[id];
  assert.ok(base && reference, `${id} is registered with a native cadence`);
  const maximum = mediaCapacity(id);
  const scene = editorScene({
    templateId: id,
    title: 'Test',
    subtitle: '',
    photos: Array.from({ length: maximum + 1 }, (_, index) => photo(`${id}-${index}`)),
    seed: 1,
    strings: { outro: '', months: [] },
    fontStack: 'Arial, sans-serif',
  });
  const cut = editorTemplate(base, scene);
  assert.equal(maximum, referencePhotoCapacity(reference, base.frames(reference.slots)));
  assert.equal(cut.frames(scene.photos.length), 1800, `${id} holds the final beat to exactly 60s`);
  assert.equal(cut.paced.used, maximum, `${id} does not count clipped photos as scheduled`);

  const shortScene = editorScene({
    templateId: id,
    title: 'Test',
    subtitle: '',
    photos: Array.from({ length: reference.slots - 1 }, (_, index) => photo(`${id}-short-${index}`)),
    seed: 1,
    strings: { outro: '', months: [] },
    fontStack: 'Arial, sans-serif',
  });
  const minutePreview = editorTemplate(base, {
    ...shortScene,
    adjustment: { ...shortScene.adjustment, lengthMode: 'minute' },
  });
  const availableIds = new Set(shortScene.photos.map(item => item.id));
  for (let frame = 0; frame < minutePreview.frames(shortScene.photos.length); frame++) {
    assert.ok(minutePreview.assetsAt(frame, shortScene).every(request => availableIds.has(request.id)),
      `${id} does not repeat or request blank slots while short in minute mode`);
  }
}

console.log('reference-extension checks passed');
