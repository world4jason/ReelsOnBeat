import { ease } from '../../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type Template } from '../contract';
import { clamp, image, photo, photoRequest, uniqueRequests } from './collage-utils';

const W = 720, H = 1280;
const TOTAL = 569;
// The source goes full screen at 4.9s. The matched edit instead spends
// these eight beats finishing its slower grid reveal.
const FINAL_CUTS = [162, 178, 194, 210, 226, 243, 259, 275, 291, 305, 347, 387, 453, 518, TOTAL];
const GRID_ORDER = [[2,1],[1,0],[2,0],[0,2],[1,2],[1,1],[0,1],[2,2],[1,3],[0,0],[2,3],[0,3]] as const;

function gridEnd(scene: Scene) {
  const a = scene.adjustment;
  return a?.lengthMode === 'minute' || (!a?.lengthMode && a?.option === 3) ? 275 : 147;
}

// The reference holds a complete grid before the full-screen cut. Keep
// the slower matched track intact and reserve two steps for the native hold.
function cellStep(scene: Scene) {
  if (scene.photos.length < GRID_ORDER.length) return 12; // Match cutFrames for short drafts.
  return Math.min(12, Math.floor((gridEnd(scene) - 7) / (GRID_ORDER.length + 2)));
}
function visibleCells(f: number, scene: Scene) {
  return Math.max(0, Math.min(GRID_ORDER.length, Math.floor((f - 7) / cellStep(scene)) + 1));
}
function fullSegment(f: number) { let segment = 0; while (segment < FINAL_CUTS.length - 1 && f >= FINAL_CUTS[segment]!) segment++; return segment; }

function drawCell(ctx: Ctx2D, f: number, scene: Scene, get: AssetLookup, index: number, x: number, y: number, w: number, h: number, start: number, end: number, entrance = 0) {
  const { item, source } = image(scene, get, index, f, 0, TOTAL, 'S');
  const t = clamp((f - start) / Math.max(1, entrance));
  const inset = 4 + (1 - t) * Math.min(150, w * 0.67);
  photo(ctx, source, item, x + inset / 2, y + inset / 2, w - inset, h - inset, {
    radius: 3, zoom: 1.025 + 0.03 * clamp((f - start) / Math.max(1, end - start)),
    alpha: t, border: '#ffffff38', borderWidth: 1,
  });
}

function drawMosaic(ctx: Ctx2D, f: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = '#08090d';
  ctx.fillRect(0, 0, W, H);
  const cols = 3, rows = 4, gap = 8;
  const cellW = (W - (cols + 1) * gap) / cols;
  const cellH = (H - (rows + 1) * gap) / rows;
  const reveal = visibleCells(f, scene);
  const step = cellStep(scene);
  for (let i = 0; i < reveal; i++) {
    const [col, row] = GRID_ORDER[i]!;
    const start = 7 + i * step;
    drawCell(ctx, f, scene, get, i, gap + col * (cellW + gap), gap + row * (cellH + gap), cellW, cellH, start, 165, step);
  }
}

function drawFull(ctx: Ctx2D, f: number, scene: Scene, get: AssetLookup) {
  const segment = fullSegment(f);
  const start = segment ? FINAL_CUTS[segment - 1]! : 147;
  const end = FINAL_CUTS[segment] ?? TOTAL;
  const current = image(scene, get, 12 + segment - (gridEnd(scene) === 275 ? 8 : 0), f, 0, TOTAL);
  const zoom = 1.03 + 0.05 * ease.inOutCubic(clamp((f - start) / Math.max(1, end - start)));
  photo(ctx, current.source, current.item, 0, 0, W, H, { zoom });
  ctx.fillStyle = 'rgba(0,0,0,.28)';
  ctx.fillRect(0, 0, W, H);
}

const cutFrames = (count: number) => count > 0 && count < GRID_ORDER.length ? 7 + count * 12 : TOTAL;

export const template: Template = {
  id: 'dtmf-grid', soundtrack: 'dtmf-grid', stage: { width: W, height: H },
  frames: cutFrames, durationFor: count => cutFrames(count) / 30,
  assetsAt(frame, scene): AssetReq[] {
    if (frame < gridEnd(scene)) return uniqueRequests(Array.from({ length: visibleCells(frame, scene) }, (_, i) => photoRequest(scene, i, frame, TOTAL, 'S')));
    return [photoRequest(scene, 12 + fullSegment(frame) - (gridEnd(scene) === 275 ? 8 : 0), frame, TOTAL)];
  },
  draw(ctx, frame, scene, get) {
    if (frame < gridEnd(scene)) drawMosaic(ctx, frame, scene, get);
    else drawFull(ctx, frame, scene, get);
  },
};
