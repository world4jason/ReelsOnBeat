import assert from 'node:assert/strict';
import { FPS } from '../src/core/timeline.ts';
import { editorTemplate, photoCapacity } from '../src/templates/editor-template.ts';
import { fixedMusicPhotoCount } from '../src/templates/fixed-music.ts';
import { mediaCapacity } from '../src/templates/media-capacity.ts';
import { minimumMedia } from '../src/templates/media-requirements.ts';
import { templates, offered, templateCatalog } from '../src/templates/registry.ts';
import { isTemplateReleased } from '../src/templates/release-status.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { soundtrackFileName } from '../src/media/soundtrack.ts';

const sceneFor = (id, count, videoAt = -1) => {
  const sample = sampleScene(id, 'zh-Hant');
  return {
    ...sample,
    photos: Array.from({ length: count }, (_, index) => ({
      ...sample.photos[index % sample.photos.length],
      id: `${id}-${index}`,
      ...(index === videoAt ? { samples: 600, videoSeconds: 20 } : {}),
    })),
  };
};

for (const count of [35, 107, 108]) {
  const scene = sceneFor('season-end', count);
  const adjustment = { ...initialState.adjustments['season-end'], lengthMode: 'minute', option: 3 };
  assert.equal(photoCapacity(templates['season-end'], { ...scene, adjustment }), 107);
}

for (const clip of [false, true, false]) {
  const scene = sceneFor('retro-play', 8, clip ? 0 : -1);
  const at = frame => templates['retro-play'].assetsAt(frame, scene)[0]?.id;
  for (const frame of [226, 240, 292]) assert.equal(at(frame), scene.photos[clip ? 0 : 1].id);
  assert.equal(at(293), scene.photos[clip ? 1 : 2].id);
}

for (const [id, frames] of [['city-moments', 1830], ['thank-year', 1833]]) {
  const base = templates[id];
  const capacity = mediaCapacity(id, initialState.adjustments[id]);
  const input = sceneFor(id, capacity);
  const full = editorScene(input, initialState.adjustments[id]);
  const nativeCut = editorTemplate(base, full);
  assert.equal(nativeCut.frames(full.photos.length), frames, `${id} keeps its full native duration at capacity`);
  assert.equal(soundtrackFileName(id, 0, 0, nativeCut.durationFor(full.photos.length)), id,
    `${id} uses its source score over 60 seconds`);
  assert.equal(soundtrackFileName(id, 0, 0, 60), `${id}-60`, `${id} keeps the recut score at 60 seconds`);
  assert.equal(capacity, id === 'city-moments' ? 34 : 61, `${id} keeps the existing photo capacity`);
}

const cinema2026Native = editorTemplate(
  templates['cinema-2026'],
  editorScene(sceneFor('cinema-2026', 60), initialState.adjustments['cinema-2026']),
);
assert.equal(cinema2026Native.frames(60), 1249, 'cinema-2026 keeps its original 1249-frame cut');
assert.equal(soundtrackFileName('cinema-2026', 0, 0, 30), 'cinema-2026',
  'cinema-2026 short cuts use the source soundtrack');
assert.equal(soundtrackFileName('cinema-2026', 0, 0, cinema2026Native.durationFor(60)), 'cinema-2026',
  'cinema-2026 original cut uses the source soundtrack');
assert.equal(soundtrackFileName('cinema-2026', 0, 0, 45), 'cinema-2026-60',
  'cinema-2026 longer cuts keep the extended soundtrack');
assert.equal(soundtrackFileName('cinema-2026', 0, 0, 60), 'cinema-2026-60',
  'cinema-2026 minute cuts keep the extended soundtrack');

assert.deepEqual(offered, templateCatalog.filter(({ id }) => isTemplateReleased(id)),
  'new-work capacity checks use the released catalog while hidden templates remain registered');
const activeFixed = offered.filter(({ id }) => fixedMusicPhotoCount(id) !== undefined).map(({ id }) => id).sort();
assert.deepEqual(activeFixed, ['mosaic', 'platform-diary', 'portal', 'year-in-motion', 'year-laurels']);


const photoDumpAdjustment = initialState.adjustments['photo-dump'];
assert.equal(mediaCapacity('photo-dump', photoDumpAdjustment), 92, 'photo-dump uses its 92 reference slots');
for (const music of ['original', 'carefree', 'inspired', 'dreams']) {
  const adjustment = { ...photoDumpAdjustment, lengthMode: 'minute', music };
  const photoDump = editorScene(sceneFor('photo-dump', 92), adjustment);
  const photoDumpCut = editorTemplate(templates['photo-dump'], photoDump);
  assert.equal(photoCapacity(templates['photo-dump'], photoDump), 92, `photo-dump ${music} capacity`);
  assert.equal(photoDumpCut.frames(92), 1890, `photo-dump ${music} preserves the 63-second original`);
  assert.ok(photoDumpCut.assetsAt(1889, photoDump).some(({ id }) => id === photoDump.photos[91]?.id),
    `photo-dump ${music} shows the 92nd slot at the end`);
}

const popAdjustment = initialState.adjustments['pop-grid'];
assert.equal(minimumMedia('pop-grid'), 8, 'pop-grid keeps all eight original cells as its minimum');
const popCapacity = mediaCapacity('pop-grid', popAdjustment);
assert.ok(popCapacity > 8, 'pop-grid can append to its eight authored slots');
const popOriginal = editorScene(sceneFor('pop-grid', 8), popAdjustment);
const pop = editorScene(sceneFor('pop-grid', popCapacity), popAdjustment);
const popCut = editorTemplate(templates['pop-grid'], pop);
assert.equal(popCut.paced?.used, popCapacity);
assert.equal(popCut.frames(popCapacity), 60 * FPS);
for (let frame = 0; frame < templates['pop-grid'].frames(8); frame++) {
  assert.deepEqual(popCut.assetsAt(frame, pop), templates['pop-grid'].assetsAt(frame, popOriginal),
    'pop-grid keeps all original source cuts before adding beats');
}
assert.ok(popCut.assetsAt(templates['pop-grid'].frames(8), pop).some(({ id }) => id === pop.photos[8]?.id),
  'pop-grid shows the first extra on its first appended beat');
const popWithVideo = editorScene(sceneFor('pop-grid', popCapacity, 8), popAdjustment);
const popVideoCut = editorTemplate(templates['pop-grid'], popWithVideo);
assert.ok(popVideoCut.frames(popCapacity) <= 60 * FPS, 'pop-grid clips added video only at the 60s ceiling');
assert.ok(popVideoCut.assetsAt(templates['pop-grid'].frames(8), popWithVideo).some(({ id }) => id === popWithVideo.photos[8]?.id),
  'pop-grid previews an added video in the first appended beat');

const recapAdjustment = initialState.adjustments['recap-moments'];
assert.equal(minimumMedia('recap-moments'), 28, 'recap-moments keeps the 28-item minimum for existing drafts');
const recapCapacity = mediaCapacity('recap-moments', recapAdjustment);
assert.equal(recapCapacity, 90, 'recap-moments appends every source beat that fits before 60s');
assert.equal(editorScene(sceneFor('recap-moments', 28), recapAdjustment).adjustment.lengthMode, 'original');
const recap = editorScene(sceneFor('recap-moments', recapCapacity), recapAdjustment);
const recapCut = editorTemplate(templates['recap-moments'], recap);
assert.equal(recapCut.paced?.used, recapCapacity);
assert.equal(recapCut.frames(recapCapacity), 60 * FPS);
const recapWithVideo = editorScene(sceneFor('recap-moments', recapCapacity, 29), recapAdjustment);
const recapVideoCut = editorTemplate(templates['recap-moments'], recapWithVideo);
assert.ok(recapVideoCut.frames(recapCapacity) <= 60 * FPS, 'recap-moments never stretches beyond the minute ceiling');
assert.ok(recapVideoCut.assetsAt(563, recapWithVideo).some(({ id }) => id === recapWithVideo.photos[29]?.id),
  'recap-moments previews a video in the first appended beat');

const pairsAdjustment = initialState.adjustments.pairs;
const pairsCapacity = mediaCapacity('pairs', pairsAdjustment);
assert.equal(pairsCapacity, 164, 'pairs keep 38 native photos and append 126 one-beat photos');
const pairs = editorScene(sceneFor('pairs', pairsCapacity), pairsAdjustment);
const pairsCut = editorTemplate(templates.pairs, pairs);
assert.equal(pairsCut.paced?.used, pairsCapacity);
assert.ok(pairsCut.frames(pairsCapacity) <= 60 * FPS);
assert.ok(pairsCut.frames(pairsCapacity) >= 60 * FPS - 12, 'pairs leave at most one beat unused');

const hereAdjustment = initialState.adjustments['here-with-me'];
const hereCapacity = mediaCapacity('here-with-me', hereAdjustment);
assert.equal(hereCapacity, 16, 'the last still can use a remaining sub-beat window');
const here = editorScene(sceneFor('here-with-me', hereCapacity), hereAdjustment);
const hereCut = editorTemplate(templates['here-with-me'], here);
assert.equal(hereCut.paced?.used, hereCapacity);
assert.equal(hereCut.frames(hereCapacity), 60 * FPS);

for (const id of activeFixed) {
  const count = fixedMusicPhotoCount(id);
  assert.equal(mediaCapacity(id), count, `${id} is capped to its original slots`);
  const adjustment = initialState.adjustments[id];
  const exact = editorScene(sceneFor(id, count), adjustment);
  const extraWithVideo = editorScene(sceneFor(id, count + 1, count), adjustment);
  assert.equal(extraWithVideo.photos.length, count, `${id} drops extra stills and clips`);
  assert.equal(editorTemplate(templates[id], extraWithVideo).frames(count), editorTemplate(templates[id], exact).frames(count),
    `${id} keeps its original runtime when extra media is present`);
}

console.log('music capacity checks passed');
