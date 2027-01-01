import type { AssetLookup, AssetReq, Ctx2D, Scene } from '../contract';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { clamp, photo, text, uniqueRequests } from './collage-utils';

// The reference flashes the finished collage and title for its first 3 frames.
// The owner had that flash removed on 2027-01-01: it is harsh on the eyes and
// repeats items. The title sits on the finished collage instead.
// See docs/template-review.zh-TW.md. In particular the middle window obscures
// the early centre card and the last two layers overlap the bottom right.
type Card = readonly [start: number, fade: number, x: number, y: number, w: number, h: number];
const cards: readonly Card[] = [
  [3, 10, 0, 0, 304, 422],
  [14, 15, 216, 144, 288, 386],
  [22, 15, 450, 244, 270, 470],
  [31, 15, 202, 450, 316, 420],
  [47, 16, 420, 440, 300, 400],
  [55, 15, 200, 850, 320, 430],
  [63, 16, 0, 258, 322, 430],
  [71, 15, 0, 518, 296, 394],
  [79, 16, 436, 802, 284, 478],
  [88, 15, 0, 812, 300, 468],
  [96, 15, 466, 0, 254, 244],
  [104, 15, 490, 872, 230, 346],
  [113, 15, 192, 418, 336, 502],
  [121, 15, 236, 0, 292, 418],
  [121, 15, 496, 1058, 224, 222],
];
export const COLLAGE_SLOTS = cards.length;
export const MAIN_START = 186;
/** The last layers have finished fading in. */
const TITLE_START = 136;
const TITLE_FADE = 10;
/**
 * First frame of the clip in each slot. When a small set loops, an item can be
 * visible in several cells at once. Those cells share one clock.
 */
export function clipStarts(slots: readonly { start: number; end: number }[], count: number) {
  const starts: number[] = [];
  for (const [slot, { start }] of slots.entries()) {
    let clip = start;
    for (let earlier = slot - count; earlier >= 0; earlier -= count) {
      if (slots[earlier]!.end > start) clip = Math.min(clip, starts[earlier]!);
    }
    starts.push(clip);
  }
  return starts;
}

// The fourth card is fully covered when the centre layer finishes fading.
const spans = cards.map(([start], slot) => ({ start, end: slot === 3 ? 127 : MAIN_START }));
const clocks: number[][] = [];

function layers(frame: number, scene: Scene) {
  if (!scene.photos.length) return [];
  const starts = clocks[scene.photos.length] ??= clipStarts(spans, scene.photos.length);
  return cards.flatMap(([start, fade, x, y, w, h], slot) => {
    if (frame < start || frame >= spans[slot]!.end) return [];
    const item = scene.photos[slot % scene.photos.length]!;
    const sample = sampleAtVideoFrame(item, frame - starts[slot]!);
    const alpha = clamp((frame - start + .5) / (fade - .5));
    return [{ item, sample, x, y, w, h, alpha }];
  });
}

export function openingAssets(frame: number, scene: Scene): AssetReq[] {
  return uniqueRequests(layers(frame, scene).map(({ item, sample }) =>
    ({ id: item.id, tier: 'S', ...(sample === undefined ? {} : { sample }) })));
}

export function drawOpening(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = '#efecd9';
  ctx.fillRect(0, 0, 720, 1280);
  for (const { item, sample, x, y, w, h, alpha } of layers(frame, scene)) {
    photo(ctx, get(item.id, 'S', sample), item, x, y, w, h, { alpha, zoom: 1 });
  }
  if (frame >= TITLE_START) {
    ctx.save();
    ctx.globalAlpha *= clamp((frame - TITLE_START + 1) / TITLE_FADE);
    text(ctx, scene.title, 360, 636, 62, '#fff', 300, {
      family: "'Snell Roundhand', 'Apple Chancery', cursive", weight: 400, shadow: true,
    });
    ctx.restore();
  }
}
