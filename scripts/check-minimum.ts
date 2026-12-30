import assert from 'node:assert/strict';
import { FPS, MIN_PHOTOS } from '../src/core/timeline';
import { editorTemplate } from '../src/templates/editor-template';
import { minimumMedia, recommendedPhotos, requiredMedia, sourceMediaCount } from '../src/templates/media-requirements';
import { offered } from '../src/templates/registry';
import { editorScene } from '../src/ui/editor-scene';
import { renderedTimeline } from '../src/ui/screens/timeline-model';
import { mediaUsage } from '../src/templates/media-usage';
import { mediaCapacity } from '../src/templates/media-capacity';
import { initialState } from '../src/ui/editor-state';
import { sampleScene } from '../src/ui/sample-photos';

assert.equal(sourceMediaCount('cinema'), 36, 'cinema source has 36 full-screen photo slots');
assert.equal(sourceMediaCount('calling'), 61, 'calling source has one opener plus 60 montage slots');

for (const tpl of offered) {
  const id = tpl.id;
  const base = sampleScene(id, 'zh-Hant');
  const variants = id === 'year-finale' ? [0, 1] as const : [0] as const;
  const paces = id === 'camera-roll' ? [4, 2] as const : [4] as const;
  for (const variant of variants) for (const cameraPace of paces) {
    const min = minimumMedia(id, cameraPace, variant);
    const sourceCount = sourceMediaCount(id, variant);
    assert.equal(recommendedPhotos(id, cameraPace, variant), min, id + ' has one advertised minimum');
    const sceneFor = (n: number) => ({
      ...base,
      photos: Array.from({ length: n }, (_, i) => ({ ...base.photos[i % base.photos.length]!, id: String(i) })),
      adjustment: { ...initialState.adjustments[id]!, variant, cameraPace },
    });
    function cut(n: number) {
      const input = sceneFor(n);
      const scene = editorScene(input, input.adjustment);
      const template = editorTemplate(tpl, scene);
      return { frames: template.frames(n), usage: mediaUsage(template, scene, renderedTimeline(template, scene)) };
    }
    const frames = (n: number) => cut(n).frames;
    const originalCut = cut(min);
    const extended = cut(min + 1);
    assert.equal(originalCut.usage.used, min, id + ' must use every required item');
    assert.equal(extended.usage.used, min + 1, id + ' must include the next item');
    assert.ok(extended.frames > originalCut.frames, id + ' must extend by adding a photo');
    const full = cut(187);
    assert.ok(full.frames <= 60 * FPS && full.frames >= extended.frames, id + ' must respect the maximum');
    assert.ok(full.usage.used >= extended.usage.used, id + ' should retain the original material');
    const capacity = mediaCapacity(id, sceneFor(min).adjustment);
    assert.ok(capacity >= min, id + ' 60-second capacity must fit its minimum');
    assert.equal(full.usage.used, capacity, id + ' 60-second schedule capacity must match actual use');
    if (capacity < 187) {
      const atCapacity = cut(capacity);
      const overCapacity = cut(capacity + 1);
      assert.equal(atCapacity.usage.used, capacity, id + ' capacity final slot is visible');
      assert.equal(overCapacity.usage.used, capacity, id + ' capacity +1 is excluded from the 60-second schedule');
      assert.ok(overCapacity.frames <= 60 * FPS, id + ' capacity +1 stays within 60 seconds');
    }
    if (sourceCount === undefined) assert.ok(frames(min) >= 15 * FPS, id + ' too short');
    else assert.equal(min, sourceCount, id + ' source slot count');
    if (min > MIN_PHOTOS) {
      if (sourceCount === undefined) assert.ok(frames(min - 1) < 15 * FPS, id + ' accepts fewer photos');
      for (const lengthMode of ['original', '30', '45', 'auto', 'minute'] as const) {
        const beforeMinimum = { ...sceneFor(min - 1), adjustment: { ...sceneFor(min - 1).adjustment, lengthMode } };
        const atMinimum = { ...sceneFor(min), adjustment: { ...sceneFor(min).adjustment, lengthMode } };
        assert.equal(requiredMedia(beforeMinimum), min, id + ' keeps the same floor for ' + lengthMode);
        assert.ok(requiredMedia(atMinimum) <= min, id + ' accepts the minimum for ' + lengthMode);
      }
      assert.equal(requiredMedia(sceneFor(min - 1)), min, id);
    }
    assert.ok(requiredMedia(sceneFor(min)) <= min, id);
    const few = sceneFor(MIN_PHOTOS);
    const original = { ...few, adjustment: { ...few.adjustment, lengthMode: 'original' as const } };
    assert.equal(requiredMedia(original), min, id);
    const mixed = { ...few, photos: few.photos.map((photo, i) =>
      i === 1 ? { ...photo, videoSeconds: 7.6, samples: 228 } : photo) };
    const needed = requiredMedia(mixed);
    assert.ok(needed >= MIN_PHOTOS, id);
    const withStills = { ...mixed, photos: [...mixed.photos, ...sceneFor(needed).photos.slice(MIN_PHOTOS)] };
    if (sourceCount === undefined) assert.ok(editorTemplate(tpl, withStills).frames(needed) >= 15 * FPS, id + ' mixed');
    else assert.ok(needed >= sourceCount, id + ' mixed source slots');
    console.log(id, { minimum: min, capacity, minimumSeconds: (frames(min) / FPS).toFixed(2) });
  }
}

const stickerWithTwelve = { ...sampleScene('sticker', 'zh-Hant'), adjustment: initialState.adjustments.sticker };
assert.equal(requiredMedia(stickerWithTwelve), 24, 'sticker uses one 24-photo minimum');
assert.equal(requiredMedia(stickerWithTwelve, true), MIN_PHOTOS, 'synthetic sample preview stays exportable');
