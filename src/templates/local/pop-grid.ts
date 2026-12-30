import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type Template } from '../contract';
import { clamp, image, photo, sampleIndex, smooth, uniqueRequests } from './collage-utils';

const W = 720, H = 1280, TOTAL = 286;
const FULL_STARTS = [147, 164, 181, 198, 215, 232, 251, 268] as const;
const CELL_W = 316, CELL_H = 354;
const GRID_CELLS = [
  [28, 92, CELL_W, CELL_H],   // photo 1: top left
  [371, 463, CELL_W, CELL_H], // photo 2: middle right after the grid expands
  [28, 463, CELL_W, CELL_H],  // photo 3: middle left after the grid expands
  [371, 92, CELL_W, CELL_H],  // photo 4: top right
  [28, 834, CELL_W, CELL_H],  // photo 5: bottom left
  [371, 834, CELL_W, CELL_H],// photo 6: bottom right
] as const;
const TWO_ROW_Y = [278, 648, 648, 278, 834, 834] as const;
const GRID_STARTS = [6, 44, 77, 95, 112, 130] as const;

function request(scene: Scene, index: number, frame: number, start: number, end: number, tier: 'S' | 'L'): AssetReq {
  const item = scene.photos[((index % scene.photos.length) + scene.photos.length) % scene.photos.length]!;
  const sample = sampleIndex(item, frame, start, end);
  return { id: item.id, tier, ...(sample === undefined ? {} : { sample }) };
}

function visibleGridCount(frame: number) {
  if (frame < GRID_STARTS[0]!) return 0;
  return GRID_STARTS.filter(start => frame >= start).length;
}

function drawCell(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup, index: number) {
  const [x, finalY, w, h] = GRID_CELLS[index]!;
  const start = GRID_STARTS[index]!;
  const enter = smooth((frame - start) / 8);
  const move = smooth((frame - 112) / 18);
  const y = TWO_ROW_Y[index]! + (finalY - TWO_ROW_Y[index]!) * move;
  const { item, source } = image(scene, get, index, frame, 0, TOTAL, 'S');

  ctx.save();
  ctx.globalAlpha *= enter;
  photo(ctx, source, item, x, y, w, h, {
    radius: 12,
    zoom: 1.02 + 0.035 * clamp((frame - start) / 42),
    border: '#fff',
    borderWidth: 2,
  });
  ctx.restore();
}

const cutFrames = (count: number) => FULL_STARTS[count] ?? TOTAL;

export const template: Template = {
  id: 'pop-grid', soundtrack: 'pop-grid', stage: { width: W, height: H },
  frames: cutFrames, durationFor: count => cutFrames(count) / 30,
  assetsAt(frame, scene): AssetReq[] {
    if (frame < 147) {
      const count = Math.min(scene.photos.length, visibleGridCount(frame));
      return uniqueRequests(Array.from({ length: count }, (_, i) => request(scene, i, frame, 0, TOTAL, 'S')));
    }
    let fullIndex = 0;
    while (fullIndex + 1 < FULL_STARTS.length && frame >= FULL_STARTS[fullIndex + 1]!) fullIndex++;
    const start = FULL_STARTS[fullIndex]!;
    const end = FULL_STARTS[fullIndex + 1] ?? TOTAL;
    return [request(scene, fullIndex, frame, start, end, 'L')];
  },
  draw(ctx, frame, scene, get) {
    ctx.fillStyle = '#111116';
    ctx.fillRect(0, 0, W, H);

    if (frame < 147) {
      const count = Math.min(scene.photos.length, visibleGridCount(frame));
      for (let i = 0; i < count; i++) drawCell(ctx, frame, scene, get, i);
      return;
    }

    let fullIndex = 0;
    while (fullIndex + 1 < FULL_STARTS.length && frame >= FULL_STARTS[fullIndex + 1]!) fullIndex++;
    const start = FULL_STARTS[fullIndex]!;
    const end = FULL_STARTS[fullIndex + 1] ?? TOTAL;
    const { item, source } = image(scene, get, fullIndex, frame, start, end, 'L');
    const progress = clamp((frame - start) / Math.max(1, end - start - 1));
    photo(ctx, source, item, 0, 0, W, H, { zoom: 1.015 + 0.055 * progress });
  },
};
