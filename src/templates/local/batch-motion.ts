import { ease, FPS } from '../../core/timeline';
import { type AssetReq, type Ctx2D, type Scene, type ScenePhoto } from '../contract';
import { coverPhoto } from '../shared/draw';

export type Beat = { start: number; end: number; photo: number };
export type PhotoImage = { photo: ScenePhoto; image: CanvasImageSource; sample?: number };

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

export function planBeats(total: number, introEnd: number, cutSeconds: readonly number[], photoCount: number): Beat[] {
  const count = Math.max(1, photoCount);
  const boundaries = [...new Set([0, Math.max(0, Math.min(total, introEnd)),
    ...cutSeconds.map((seconds) => Math.round(seconds * FPS)).filter((frame) => frame > introEnd && frame < total), total])]
    .sort((a, b) => a - b);
  // A user may choose more clips than the reference. Divide the longest montage holds to show each one.
  let guard = 0;
  while (boundaries.length - 1 < count && guard++ < count * 3) {
    let target = -1;
    let longest = 1;
    for (let i = 1; i < boundaries.length - 1; i++) {
      const length = boundaries[i + 1]! - boundaries[i]!;
      if (length > longest) { longest = length; target = i; }
    }
    if (target < 0) break;
    boundaries.splice(target + 1, 0, boundaries[target]! + Math.floor(longest / 2));
  }
  return boundaries.slice(0, -1).map((start, index) => ({
    start,
    end: boundaries[index + 1]!,
    photo: index % count,
  }));
}

export function beatAt(beats: readonly Beat[], frame: number) {
  let index = beats.findIndex((beat) => frame < beat.end);
  if (index < 0) index = beats.length - 1;
  return { beat: beats[index]!, index, previous: beats[index - 1] };
}

/** Return the incoming shot and its outgoing neighbour during a centred transition. */
export function transitionAt(beats: readonly Beat[], frame: number, frames: number) {
  const active = beatAt(beats, frame);
  const plain = { ...active, previous: undefined, fadeStart: active.beat.start, fadeFrames: 0 };
  if (frames <= 0 || !beats.length) return plain;
  const duration = (beat: Beat) => beat.end - beat.start;
  const transition = (left: Beat, right: Beat) => Math.min(frames, duration(left), duration(right));
  const fadeStart = (beat: Beat, length: number) => beat.start - length / 2;
  const incoming = beats[active.index + 1];
  if (incoming) {
    const length = transition(active.beat, incoming);
    const start = fadeStart(incoming, length);
    if (length >= 2 && frame >= start && frame < start + length) {
      return { beat: incoming, index: active.index + 1, previous: active.beat, fadeStart: start, fadeFrames: length };
    }
  }
  if (active.previous) {
    const length = transition(active.previous, active.beat);
    const start = fadeStart(active.beat, length);
    if (length >= 2 && frame >= start && frame < start + length) {
      return { beat: active.beat, index: active.index, previous: active.previous, fadeStart: start, fadeFrames: length };
    }
  }
  return plain;
}

export function sampleFor(photo: ScenePhoto, beat: Beat, frame: number) {
  if (!photo.samples) return undefined;
  const progress = clamp((frame - beat.start) / Math.max(1, beat.end - beat.start));
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

export function beatAssets(scene: Scene, beats: readonly Beat[], frame: number, crossfade: number): AssetReq[] {
  if (!scene.photos.length) return [];
  const active = beatAt(beats, frame).beat;
  const transition = transitionAt(beats, frame, crossfade);
  const beat = active;
  const photo = scene.photos[beat.photo % scene.photos.length]!;
  const reqs: AssetReq[] = [{ id: photo.id, tier: 'L', sample: sampleFor(photo, beat, frame) }];
  if (transition.previous) {
    const other = transition.beat === active ? transition.previous : transition.beat;
    const otherPhoto = scene.photos[other.photo % scene.photos.length]!;
    const otherFrame = Math.min(frame, other.end - 1);
    const sample = sampleFor(otherPhoto, other, otherFrame);
    reqs.push({ id: otherPhoto.id, tier: 'L', ...(sample === undefined ? {} : { sample }) });
  }
  return reqs;
}

export function paintBeat(ctx: Ctx2D, scene: Scene, beats: readonly Beat[], frame: number,
  imageFor: (photo: ScenePhoto, sample?: number) => CanvasImageSource,
  width: number, height: number, options: { crossfade?: number; zoom?: number; pan?: number; overscan?: number } = {}) {
  if (!scene.photos.length) return;
  const { beat, previous, fadeStart, fadeFrames } = transitionAt(beats, frame, options.crossfade ?? 0);
  const overscan = options.overscan ?? 12;
  const crossfadeOverscan = options.overscan ?? 0;
  const photo = scene.photos[beat.photo % scene.photos.length]!;
  const sample = sampleFor(photo, beat, frame);
  const p = clamp((frame - beat.start) / Math.max(1, beat.end - beat.start - 1));
  if (previous && fadeFrames > 0) {
    const oldPhoto = scene.photos[previous.photo % scene.photos.length]!;
    const oldSample = sampleFor(oldPhoto, previous, Math.min(frame, previous.end - 1));
    coverPhoto(ctx, imageFor(oldPhoto, oldSample), oldPhoto, 0, 0, width, height, 1.025);
    ctx.save();
    ctx.globalAlpha = ease.smooth((frame - fadeStart) / fadeFrames);
    const dx = Math.sin(p * Math.PI) * (options.pan ?? 0.02) * width;
    coverPhoto(ctx, imageFor(photo, sample), photo, dx - crossfadeOverscan, -crossfadeOverscan, width + crossfadeOverscan * 2, height + crossfadeOverscan * 2, (options.zoom ?? 1.04) + 0.035 * p);
    ctx.restore();
    return;
  }
  const direction = beat.photo % 2 === 0 ? 1 : -1;
  const dx = direction * (p - 0.5) * (options.pan ?? 0.024) * width;
  const dy = Math.sin(p * Math.PI) * (beat.photo % 3 - 1) * height * 0.012;
  ctx.save();
  ctx.translate(dx, dy);
  coverPhoto(ctx, imageFor(photo, sample), photo, -overscan, -overscan, width + overscan * 2, height + overscan * 2,
    (options.zoom ?? 1.045) + 0.04 * ease.inOutCubic(p));
  ctx.restore();
}

export function addVignette(ctx: Ctx2D, width: number, height: number, strength = 0.46) {
  const shade = ctx.createRadialGradient(width / 2, height / 2, width * 0.14, width / 2, height / 2, Math.max(width, height) * 0.78);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);
}

export function rounded(ctx: Ctx2D, x: number, y: number, width: number, height: number, radius: number, fill: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.fillStyle = fill;
  ctx.fill();
}

