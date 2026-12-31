import type { AssetReq, Scene, Template } from '../contract';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { clamp, photo, uniqueRequests } from './collage-utils';
import { clipStarts, COLLAGE_SLOTS, drawOpening, MAIN_START, openingAssets } from './photo-dump-opening';
import { CAPACITY, opacityAt, planPhotoDump, storyboard, topAt, TOTAL } from './photo-dump-schedule';

const W = 720, H = 1280;

// Use the same visible set and local clock for preview, export and clip requests.
// A rolling card's clip starts when its leading edge reaches the viewport.
function panelsAt(frame: number) {
  const cells = storyboard.flatMap((cell, index) => {
    if (frame < cell.start || frame >= cell.end) return [];
    const [x, top, w, h] = cell.box;
    const y = cell.path ? topAt(cell.path, frame) : top;
    if (y >= H || y + h <= 0) return [];
    return [{
      index, x, y, w, h,
      alpha: opacityAt(cell, frame - cell.start),
      radius: cell.path ? 32 : 0,
    }];
  });
  // The last lower strip remains in front of the first full shot for one frame.
  return frame === 1036 ? cells.reverse() : cells;
}

type Panel = ReturnType<typeof panelsAt>[number];
const cache: Panel[][] = [];
function visible(frame: number) {
  return cache[frame] ??= panelsAt(frame);
}

const clocks: number[][] = [];
function resolve(scene: Scene, frame: number, { index }: Panel) {
  const count = scene.photos.length;
  const starts = clocks[count] ??= clipStarts(storyboard, count);
  const item = scene.photos[(COLLAGE_SLOTS + index) % count]!;
  return { item, sample: sampleAtVideoFrame(item, frame - starts[index]!) };
}

export const photoDumpPhotoCapacity = () => CAPACITY;

export function photoDumpOnBeat(base: Template, scene: Scene): Template {
  const { used, clipped } = planPhotoDump(scene.photos);
  return { ...base, paced: { used, clipped } };
}

export const template: Template = {
  id: 'photo-dump', soundtrack: 'photo-dump', stage: { width: W, height: H },
  frames: () => TOTAL, durationFor: () => TOTAL / 30,
  assetsAt(time, scene): AssetReq[] {
    if (!scene.photos.length) return [];
    const frame = clamp(Math.floor(time), 0, TOTAL - 1);
    if (frame < MAIN_START) return openingAssets(frame, scene);
    return uniqueRequests(visible(frame).map(panel => {
      const { item, sample } = resolve(scene, frame, panel);
      return { id: item.id, tier: 'L', ...(sample === undefined ? {} : { sample }) };
    }));
  },
  draw(ctx, time, scene, get) {
    const frame = clamp(Math.floor(time), 0, TOTAL - 1);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (!scene.photos.length) return;
    if (frame < MAIN_START) return drawOpening(ctx, frame, scene, get);
    for (const panel of visible(frame)) {
      const { item, sample } = resolve(scene, frame, panel);
      photo(ctx, get(item.id, 'L', sample), item, panel.x, panel.y, panel.w, panel.h,
        { alpha: panel.alpha, radius: panel.radius, zoom: 1 });
    }
  },
};
