import { adjustedScene, isRecap, preset, type Adjustment } from '../templates/adjustments';
import type { Scene } from '../templates/contract';
import { fixedNativePhotoCount, fixedPhotoCount, sourceMediaCount } from '../templates/media-requirements';
import { isFixedReferenceLength } from '../templates/reference-extension';
import { fixedMusicPhotoCount } from '../templates/fixed-music';

/** A single cut for the editor, restored projects, preview and export.
 * The length option is now an internal soundtrack selector, never a user override. */
export function editorScene(scene: Scene, value?: Adjustment): Scene {
  const id = scene.templateId;
  const fixedCount = fixedPhotoCount(id, (value ?? scene.adjustment)?.variant);
  const fixedMusicCount = fixedMusicPhotoCount(id, (value ?? scene.adjustment)?.variant);
  const fixedNativeCount = fixedNativePhotoCount(id, (value ?? scene.adjustment)?.variant);
  if (fixedCount !== undefined && scene.photos.length > fixedCount) {
    scene = { ...scene, photos: scene.photos.slice(0, fixedCount) };
  }
  if (id === 'timeline' || scene.localAudio) return adjustedScene(scene, value);
  const current = value ?? preset(id);
  const slots = sourceMediaCount(id, current.variant);
  const original = id !== 'camera-roll' && (fixedMusicCount !== undefined
    || (fixedNativeCount !== undefined && scene.photos.length >= fixedNativeCount)
    || (slots !== undefined && (scene.photos.length <= slots || isFixedReferenceLength(id))));
  return adjustedScene(scene, {
    ...current,
    lengthMode: original ? 'original' : 'minute',
    option: isRecap(id) ? (original ? 0 : 3) : current.option,
    speed: 100,
  });
}
