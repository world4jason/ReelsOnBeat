import type { AssetReq, Scene, Template } from '../contract';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { clamp, photo, uniqueRequests } from './collage-utils';
import { COLLAGE_SLOTS, drawOpening, openingAssets } from './photo-dump-opening';
import { CAPACITY, MAIN_START, planPhotoDump, storyboard, topAt, TOTAL } from './photo-dump-schedule';

const W = 720, H = 1280;

// Use the same visible set and local clock for preview, export and clip requests.
// A rolling card's clip starts when its leading edge reaches the viewport.
function panelsAt(frame: number) {
  const cells = storyboard.flatMap((cell, index) => {
    if (frame < cell.start || frame >= cell.end) return [];
    const [x, top, w, h] = cell.box;
    const y = cell.path ? topAt(cell.path, frame) : top;
    if (y >= H || y + h <= 0) return [];
    const elapsed = frame - cell.start;
    const t = cell.fade ? clamp((elapsed + 1) / cell.fade) : 1;
    return [{
      slot: COLLAGE_SLOTS + index, elapsed, x, y, w, h,
      alpha: t * (.55 + .45 * t * (3 - 2 * t)),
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

function resolve(scene: Scene, panel: Panel) {
  const item = scene.photos[panel.slot % scene.photos.length]!;
  return { item, sample: sampleAtVideoFrame(item, panel.elapsed) };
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
      const { item, sample } = resolve(scene, panel);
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
      const { item, sample } = resolve(scene, panel);
      photo(ctx, get(item.id, 'L', sample), item, panel.x, panel.y, panel.w, panel.h,
        { alpha: panel.alpha, radius: panel.radius, zoom: 1 });
    }
  },
};
