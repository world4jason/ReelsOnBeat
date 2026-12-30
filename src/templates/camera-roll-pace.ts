import { FPS } from '../core/timeline';
import type { Scene } from './contract';

/** Number of Past Lives beats held by each photo in the matched edit. */
export type CameraRollPace = 2 | 4;

const PAST_LIVES_BPM = 116;
export const CAMERA_ROLL_DOWNBEAT_FRAME = Math.round(3.73 * FPS);
const MAX_SLOW_PHOTOS = 28;

/** Maximum number of stills that fit on the fixed Past Lives beat grid. */
export function matchedCameraRollPhotoCapacity(pace?: CameraRollPace) {
  const step = cameraRollPace(pace) * 60 / PAST_LIVES_BPM;
  return Math.floor((60 - CAMERA_ROLL_DOWNBEAT_FRAME / FPS) / step + 1e-9) + 1;
}

export function cameraRollPace(value?: CameraRollPace): CameraRollPace {
  return value === 2 ? 2 : 4;
}

/** The slower cut has room for 28 photos within one minute. */
export function matchedCameraRollPhotoCount(count: number, pace?: CameraRollPace) {
  const photos = Math.max(0, Math.floor(count));
  const capacity = cameraRollPace(pace) === 4 ? MAX_SLOW_PHOTOS : matchedCameraRollPhotoCapacity(pace);
  return Math.min(photos, capacity);
}

/** Keep each beat interval intact, ending after the final photo's full hold. */
export function matchedCameraRollDurationFrames(count: number, pace?: CameraRollPace) {
  const photos = matchedCameraRollPhotoCount(count, pace);
  if (photos === 0) return 0;
  const beatsPerPhoto = cameraRollPace(pace);
  const stepSeconds = beatsPerPhoto * 60 / PAST_LIVES_BPM;
  return Math.min(60 * FPS, Math.round((3.73 + (photos - 1) * stepSeconds) * FPS));
}

export function matchedCameraRollCutFrames(count: number, pace?: CameraRollPace) {
  const photos = matchedCameraRollPhotoCount(count, pace);
  const stepSeconds = cameraRollPace(pace) * 60 / PAST_LIVES_BPM;
  return Array.from({ length: Math.max(0, photos - 1) }, (_, index) =>
    Math.round((3.73 + index * stepSeconds) * FPS));
}

export function isMatchedCameraRoll(adjustment?: {
  lengthMode?: string;
  option?: number;
  music?: string;
}) {
  return adjustment !== undefined && adjustment.music === undefined && (
    adjustment.lengthMode === 'minute'
    || (!adjustment.lengthMode && adjustment.option === 3)
  );
}

/** Cap the slow version's displayed assets so the authored tempo stays fixed. */
export function matchedCameraRollScene<T extends Scene>(scene: T): T {
  const visibleCount = matchedCameraRollPhotoCount(scene.photos.length, scene.adjustment?.cameraPace);
  return visibleCount === scene.photos.length
    ? scene
    : { ...scene, photos: scene.photos.slice(0, visibleCount) };
}
