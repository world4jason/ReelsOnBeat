export const FPS = 30;
export const MIN_FRAMES = 300;
export const MAX_FRAMES = 600;
export const MIN_PHOTOS = 6;
/** Fewest items any released template accepts. Guides and hints quote it. */
export const FEWEST_ITEMS = 7;
// Editors and projects keep a fixed technical ceiling. Templates with a
// paced soundtrack expose their lower, count-based 60-second capacity.
// 206 = alive-ghost's full 60-second schedule (180 BPM fast cuts); every
// other template's capacity stays below the old 187 ceiling.
export const MAX_PHOTOS = 206;
// Opening + 185 separate photo entrances + closing.
export const TIMELINE_LIMIT = 187;
export const TIMELINE_FRAMES = 1074;
/** Only the template the ceiling was raised for takes more than the others. */
export const mediaLimit = (template: string) => (template === 'alive-ghost' ? MAX_PHOTOS : TIMELINE_LIMIT);

export const clampFrames = (frames: number): number => Math.min(MAX_FRAMES, Math.max(MIN_FRAMES, frames));

/** Splits `totalFrames` by weight into whole frames that sum exactly, each at least `minFrames`. */
export function distribute(totalFrames: number, weights: number[], minFrames: number): number[] {
  const spare = totalFrames - weights.length * minFrames;
  if (spare < 0) throw new RangeError(`${totalFrames} frames cannot hold ${weights.length} x ${minFrames}`);
  const sum = weights.reduce((a, b) => a + b, 0);
  let weight = 0;
  let used = 0;
  // Rounding the running total, not each share, keeps the sum exact.
  return weights.map((w) => {
    weight += w;
    const upTo = Math.round((spare * weight) / sum);
    const length = minFrames + upTo - used;
    used = upTo;
    return length;
  });
}

/** A half-open frame range, `[start, end)`. */
export type Segment = { index: number; start: number; end: number };

export function layout(lengths: number[], offset = 0): Segment[] {
  let start = offset;
  return lengths.map((length, index) => {
    const segment = { index, start, end: start + length };
    start = segment.end;
    return segment;
  });
}

/** `local` is the position inside the segment, from 0 up to but not including 1. */
export function locate(segments: Segment[], frame: number): { index: number; local: number } | null {
  const hit = segments.find((s) => frame >= s.start && frame < s.end);
  return hit ? { index: hit.index, local: (frame - hit.start) / (hit.end - hit.start) } : null;
}

/** The length of a video that grows by `perPhoto` frames for each photo above the fewest. */
export const pacedFrames = (photos: number, perPhoto: number): number =>
  clampFrames(Math.round(MIN_FRAMES + (photos - MIN_PHOTOS) * perPhoto));

/** `n` cuts that get shorter: the weights run evenly from `startBeats` to `endBeats`. */
export function accelerate(n: number, totalFrames: number, startBeats: number, endBeats: number, minFrames = 6): number[] {
  const weights = Array.from({ length: n }, (_, i) => startBeats + ((endBeats - startBeats) * i) / Math.max(1, n - 1));
  return distribute(totalFrames, weights, minFrames);
}

/** Easings over 0..1. Input outside that range is clamped. */
const unit = (x: number) => Math.min(1, Math.max(0, x));
export const ease = {
  smooth: (x: number) => {
    const t = unit(x);
    return t * t * (3 - 2 * t);
  },
  outCubic: (x: number) => 1 - (1 - unit(x)) ** 3,
  inOutCubic: (x: number) => (unit(x) < 0.5 ? 4 * unit(x) ** 3 : 1 - (-2 * unit(x) + 2) ** 3 / 2),
  /** Goes a little past 1 before it settles. */
  outBack: (x: number) => 1 + 2.70158 * (unit(x) - 1) ** 3 + 1.70158 * (unit(x) - 1) ** 2,
};
