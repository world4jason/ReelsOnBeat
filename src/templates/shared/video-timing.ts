import { FPS } from '../../core/timeline';
import type { ScenePhoto } from '../contract';

type VideoMedia = Pick<ScenePhoto, 'samples' | 'videoSeconds'>;

/** Source duration used by a template, with decoded sample count as a fallback. */
export function videoDurationSeconds(photo: VideoMedia, fps = FPS): number {
  if (Number.isFinite(photo.videoSeconds) && (photo.videoSeconds ?? 0) > 0) return photo.videoSeconds!;
  return Number.isFinite(photo.samples) && (photo.samples ?? 0) > 0 ? photo.samples! / fps : 0;
}

/** Whole output frames needed to play an imported video at its source rate. */
export function videoDurationFrames(photo: VideoMedia, fps = FPS): number {
  if (!Number.isFinite(photo.samples) || (photo.samples ?? 0) <= 0) return 0;
  return Math.ceil(videoDurationSeconds(photo, fps) * fps - 1e-6);
}

/** Map an elapsed output frame to the source sample at normal playback speed. */
export function sampleAtVideoFrame(
  photo: VideoMedia,
  elapsedFrames: number,
  fps = FPS,
  durationSeconds = videoDurationSeconds(photo, fps),
): number | undefined {
  const samples = photo.samples;
  if (!Number.isFinite(samples) || (samples ?? 0) <= 0 || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return undefined;
  }
  const elapsedSeconds = Number.isFinite(elapsedFrames) ? Math.max(0, elapsedFrames / fps) : 0;
  const sample = Math.floor(elapsedSeconds / durationSeconds * samples!);
  return Math.min(samples! - 1, Math.max(0, sample));
}
