import assert from 'node:assert/strict';
import { FPS } from '../src/core/timeline.ts';
import { editorTemplate, videoEditInfo } from '../src/templates/editor-template.ts';
import { templates } from '../src/templates/registry.ts';
import { minimumMedia } from '../src/templates/media-requirements.ts';
import { mediaCapacity } from '../src/templates/media-capacity.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { FLASH_END, FLASH_STILL } from '../src/templates/local/dtmf-grid.ts';

const videoIndex = 4;

function makeScene(id, count, video = undefined) {
  const base = sampleScene(id, 'zh-Hant');
  return {
    ...base,
    photos: Array.from({ length: count }, (_, index) => ({
      ...base.photos[index % base.photos.length],
      id: `${id}-video-slot-${index}`,
      ...(index === videoIndex && video ? {
        samples: video.seconds * FPS,
        videoSeconds: video.seconds,
        ...(video.edit ? { videoEdit: video.edit } : {}),
      } : {}),
    })),
  };
}

function makeCut(id, count, video) {
  const scene = editorScene(makeScene(id, count, video), initialState.adjustments[id]);
  return { scene, cut: editorTemplate(templates[id], scene) };
}

function frameSignature(cut, scene, frame) {
  return cut.assetsAt(frame, scene).map(({ id, tier }) => `${id}:${tier}`);
}

function assertSameSchedule(id, count, stillCut, stillScene, videoCut, videoScene, label) {
  assert.equal(videoCut.frames(count), stillCut.frames(count), `${id} ${label} keeps the photo-only runtime`);
  for (let frame = 0; frame < stillCut.frames(count); frame++) {
    assert.deepEqual(
      frameSignature(videoCut, videoScene, frame),
      frameSignature(stillCut, stillScene, frame),
      `${id} ${label} keeps the same photos, order, and cut at output frame ${frame}`,
    );
  }
}

function visibleRuns(cut, scene, id, fromFrame = 0) {
  const runs = [];
  let start = -1;
  for (let frame = fromFrame; frame < cut.frames(scene.photos.length); frame++) {
    const shown = cut.assetsAt(frame, scene).some(request => request.id === id);
    if (shown && start < 0) start = frame;
    if (!shown && start >= 0) {
      runs.push({ start, end: frame });
      start = -1;
    }
  }
  if (start >= 0) runs.push({ start, end: cut.frames(scene.photos.length) });
  return runs;
}

function assertNormalSpeedThenFreeze(id, scene, cut, seconds, startSeconds, endSeconds) {
  const videoId = scene.photos[videoIndex].id;
  const fromFrame = id === 'dtmf-grid' ? FLASH_END : 0;
  if (fromFrame > 0) {
    const expectedOpeningSample = cut.assetsAt(FLASH_STILL, scene)
      .find(item => item.id === videoId)?.sample;
    assert.notEqual(expectedOpeningSample, undefined, 'dtmf-grid F142 includes the fifth video sample');
    for (let frame = 0; frame < fromFrame; frame++) {
      for (const request of cut.assetsAt(frame, scene).filter(item => item.id === videoId)) {
        assert.equal(request.sample, expectedOpeningSample,
          `${id} authored opening freeze holds the F142 output sample at frame ${frame}`);
      }
    }
  }

  const sourceStart = Math.round(startSeconds * FPS);
  const sourceEnd = Math.round(endSeconds * FPS);
  const runs = visibleRuns(cut, scene, videoId, fromFrame);
  assert.ok(runs.length, `${id} displays its fifth video in the authored schedule`);
  for (const run of runs) {
    for (let frame = run.start; frame < run.end; frame++) {
      const expected = Math.min(sourceEnd - 1, sourceStart + frame - run.start);
      const requests = cut.assetsAt(frame, scene).filter(item => item.id === videoId);
      assert.ok(requests.length, `${id} video remains requested at output frame ${frame}`);
      for (const request of requests) {
        assert.equal(request.sample, expected,
          `${id} plays the selected range at source speed and freezes its tail at output frame ${frame}`);
      }
    }
  }
}

for (const id of Object.keys(templates)) {
  const count = Math.max(videoIndex + 1, minimumMedia(id));
  const still = makeCut(id, count);
  for (const video of [
    { seconds: 10 },
    { seconds: 1 },
    { seconds: 10, edit: { startSeconds: 2, endSeconds: 5, extend: false } },
  ]) {
    const { scene, cut } = makeCut(id, count, video);
    const label = video.edit ? 'selected 2–5 second segment' : `${video.seconds}-second clip`;
    assertSameSchedule(id, count, still.cut, still.scene, cut, scene, label);
    assertNormalSpeedThenFreeze(
      id,
      scene,
      cut,
      video.seconds,
      video.edit?.startSeconds ?? 0,
      video.edit?.endSeconds ?? video.seconds,
    );
    const slot = cut.videoSlots?.get(scene.photos[videoIndex].id);
    assert.ok(slot, `${id} exposes video-slot information for the fifth item`);
    assert.ok(slot.slotSeconds > 0, `${id} reports a positive fifth-item display duration`);
  }
}

// A one-minute source in an otherwise full project may never evict the last
// item or compress the remaining photos. Include hidden templates and legacy templates.
for (const id of Object.keys(templates)) {
  const count = mediaCapacity(id, initialState.adjustments[id]);
  if (count <= videoIndex) continue;
  const still = makeCut(id, count);
  const mixed = makeCut(id, count, { seconds: 60 });
  assertSameSchedule(id, count, still.cut, still.scene, mixed.cut, mixed.scene, 'full project');
}

// Retro Play has enough room after its original eight-photo run to opt into
// extending the fifth video's 20-second segment. The schedule may move later
// assets, but must preserve every later shot's frame count.
const extendId = 'retro-play';
const extendCount = 8;
const extendVideo = { seconds: 20, edit: { startSeconds: 0, endSeconds: 20, extend: false } };
const defaultExtensionCase = makeCut(extendId, extendCount, extendVideo);
const proposedEdit = { startSeconds: 0, endSeconds: 20, extend: true };
const extensionInfo = videoEditInfo(defaultExtensionCase.scene, defaultExtensionCase.scene.photos[videoIndex].id, proposedEdit);
const extensionSlot = defaultExtensionCase.cut.videoSlots?.get(defaultExtensionCase.scene.photos[videoIndex].id);
assert.equal(Math.round((extensionSlot?.slotSeconds ?? 0) * FPS), 62,
  'retro-play fifth item keeps its measured 62-frame slot before opt-in extension');
assert.equal(extensionSlot?.canExtend, true, 'retro-play fifth item exposes available extension time');
const enabledExtensionCase = makeCut(extendId, extendCount, {
  ...extendVideo,
  edit: proposedEdit,
});

if (extensionInfo.canExtend) {
  assert.ok(extensionInfo.extraSeconds > 0, 'retro-play reports available opt-in extension time');
  assertNormalSpeedThenFreeze(extendId, enabledExtensionCase.scene, enabledExtensionCase.cut, 20, 0, 20);
  assert.equal(
    enabledExtensionCase.cut.frames(extendCount) - defaultExtensionCase.cut.frames(extendCount),
    Math.round(extensionInfo.extraSeconds * FPS),
    'opt-in extension adds only its advertised frames',
  );
  const firstVideoFrame = visibleRuns(
    defaultExtensionCase.cut,
    defaultExtensionCase.scene,
    defaultExtensionCase.scene.photos[videoIndex].id,
  )[0]?.start ?? 0;
  for (let frame = 0; frame < firstVideoFrame; frame++) {
    assert.deepEqual(
      enabledExtensionCase.cut.assetsAt(frame, enabledExtensionCase.scene),
      defaultExtensionCase.cut.assetsAt(frame, defaultExtensionCase.scene),
      `retro-play extension leaves earlier frame ${frame} unchanged`,
    );
  }
  for (let index = videoIndex + 1; index < extendCount; index++) {
    const photoId = enabledExtensionCase.scene.photos[index].id;
    assert.deepEqual(
      visibleRuns(enabledExtensionCase.cut, enabledExtensionCase.scene, photoId).map(run => run.end - run.start),
      visibleRuns(defaultExtensionCase.cut, defaultExtensionCase.scene, photoId).map(run => run.end - run.start),
      `retro-play extension preserves every later run duration for item ${index + 1}`,
    );
  }
} else {
  assert.fail('retro-play at eight items should have room to extend its fifth video');
}

const fullCount = mediaCapacity(extendId);
const fullDefault = makeCut(extendId, fullCount, extendVideo);
const fullEnabled = makeCut(extendId, fullCount, { ...extendVideo, edit: proposedEdit });
const fullInfo = videoEditInfo(fullDefault.scene, fullDefault.scene.photos[videoIndex].id, proposedEdit);
assert.equal(fullInfo.canExtend, false, 'retro-play at full capacity has no extension room');
assert.equal(fullInfo.extraSeconds, 0, 'retro-play at full capacity advertises no extra time');
assert.equal(fullEnabled.cut.frames(fullCount), fullDefault.cut.frames(fullCount),
  'retro-play at full capacity keeps the default total runtime');
for (let frame = 0; frame < fullDefault.cut.frames(fullCount); frame++) {
  assert.deepEqual(
    fullEnabled.cut.assetsAt(frame, fullEnabled.scene),
    fullDefault.cut.assetsAt(frame, fullDefault.scene),
    `retro-play at full capacity is unchanged by extension opt-in at frame ${frame}`,
  );
}

console.log('video slot checks passed');
