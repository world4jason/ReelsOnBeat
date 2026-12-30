import assert from 'node:assert/strict';
import { FPS, MIN_PHOTOS } from '../src/core/timeline';
import { editorTemplate } from '../src/templates/editor-template';
import { minimumMedia, recommendedPhotos, requiredMedia, sourceMediaCount } from '../src/templates/media-requirements';
import { offered } from '../src/templates/registry';
import { initialState } from '../src/ui/editor-state';
import { sampleScene } from '../src/ui/sample-photos';

for (const tpl of offered) {
  const id = tpl.id;
  const base = sampleScene(id, 'zh-Hant');
  const variants = id === 'year-finale' ? [0, 1] as const : [0] as const;
  const paces = id === 'camera-roll' ? [4, 2] as const : [4] as const;
  for (const variant of variants) for (const cameraPace of paces) {
    const min = minimumMedia(id, cameraPace, variant);
    const sourceCount = sourceMediaCount(id, variant);
    assert.ok(recommendedPhotos(id, cameraPace, variant) >= min, id + ' recommendation below minimum');
    const sceneFor = (n: number) => ({
      ...base,
      photos: Array.from({ length: n }, (_, i) => ({ ...base.photos[i % base.photos.length]!, id: String(i) })),
      adjustment: { ...initialState.adjustments[id]!, variant, cameraPace },
    });
    const frames = (n: number) => editorTemplate(tpl, sceneFor(n)).frames(n);
    if (sourceCount === undefined) assert.ok(frames(min) >= 15 * FPS, id + ' too short');
    else assert.equal(min, sourceCount, id + ' source slot count');
    if (min > MIN_PHOTOS) {
      if (sourceCount === undefined) assert.ok(frames(min - 1) < 15 * FPS, id + ' accepts fewer photos');
      for (const lengthMode of ['original', '30', '45', 'auto', 'minute'] as const) {
        const beforeMinimum = { ...sceneFor(min - 1), adjustment: { ...sceneFor(min - 1).adjustment, lengthMode } };
        const atMinimum = { ...sceneFor(min), adjustment: { ...sceneFor(min).adjustment, lengthMode } };
        if (sourceCount !== undefined) {
          assert.equal(requiredMedia(beforeMinimum), min, id + ' requires source slots for ' + lengthMode);
          assert.ok(requiredMedia(atMinimum) <= min, id + ' accepts source count for ' + lengthMode);
        } else if (lengthMode === 'minute') {
          assert.equal(requiredMedia(beforeMinimum), min, id + ' follow minimum');
          assert.ok(requiredMedia(atMinimum) <= min, id + ' follow minimum accepted');
        } else {
          assert.equal(requiredMedia(beforeMinimum), MIN_PHOTOS, id + ' keeps floor for ' + lengthMode);
        }
      }
      if (sourceCount === undefined) assert.equal(requiredMedia(sceneFor(min - 1)), min, id);
    }
    assert.ok(requiredMedia(sceneFor(min)) <= min, id);
    const few = sceneFor(MIN_PHOTOS);
    const original = { ...few, adjustment: { ...few.adjustment, lengthMode: 'original' as const } };
    assert.equal(requiredMedia(original), sourceCount ?? MIN_PHOTOS, id);
    const mixed = { ...few, photos: few.photos.map((photo, i) =>
      i === 1 ? { ...photo, videoSeconds: 7.6, samples: 228 } : photo) };
    const needed = requiredMedia(mixed);
    assert.ok(needed >= MIN_PHOTOS, id);
    const withStills = { ...mixed, photos: [...mixed.photos, ...sceneFor(needed).photos.slice(MIN_PHOTOS)] };
    if (sourceCount === undefined) assert.ok(editorTemplate(tpl, withStills).frames(needed) >= 15 * FPS, id + ' mixed');
    else assert.ok(needed >= sourceCount, id + ' mixed source slots');
    console.log(id, min, (frames(min) / FPS).toFixed(2));
  }
}

const stickerWithTwelve = { ...sampleScene('sticker', 'zh-Hant'), adjustment: initialState.adjustments.sticker };
assert.equal(requiredMedia(stickerWithTwelve), 24, 'sticker sample follows the advertised 24-photo minimum');
assert.equal(requiredMedia(stickerWithTwelve, true), MIN_PHOTOS, 'synthetic sample preview stays exportable');
