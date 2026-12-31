import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type Template } from '../contract';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { clamp, photo, smooth, text, uniqueRequests } from './collage-utils';
import {
  beatIn, CAPACITY, cellStart, COLLAGE_SLOTS, filmScroll, fullPlan, MAIN_START, planPhotoDump, TOTAL, type Plan,
} from './photo-dump-schedule';

const W = 720, H = 1280;
const COLLAGE_CARD_FRAMES = 15;
const CARDS = [
  [18, 42, 284, 245], [335, 120, 335, 300], [95, 330, 280, 295], [390, 463, 274, 250],
  [22, 680, 309, 290], [362, 742, 316, 305], [90, 957, 285, 267], [397, 1056, 295, 188],
  [12, 110, 250, 280], [288, 685, 262, 230], [230, 315, 284, 280], [420, 71, 260, 300],
] as const;

type Panel = {
  slot: number; x: number; y: number; w: number; h: number;
  elapsed: number; alpha: number; zoom: number; radius: number;
};

const cardCount = (frame: number, scene: Scene) =>
  Math.min(COLLAGE_SLOTS, scene.photos.length, Math.max(1, Math.floor(frame / COLLAGE_CARD_FRAMES) + 1));

function resolve(scene: Scene, slot: number, elapsed: number) {
  const item = scene.photos[slot % scene.photos.length]!;
  return { item, sample: sampleAtVideoFrame(item, elapsed) };
}

function collage(ctx: Ctx2D, f: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ebe4d4'; ctx.fillRect(0, 0, W, 16);
  for (let i = 0; i < cardCount(f, scene); i++) {
    const [x, y, w, h] = CARDS[i]!;
    const t = smooth((f - i * COLLAGE_CARD_FRAMES) / 16);
    const { item, sample } = resolve(scene, i, f);
    const border = 7;
    ctx.save();
    ctx.shadowColor = 'rgba(32,25,14,.22)'; ctx.shadowBlur = 9; ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#fffcf6'; ctx.fillRect(x - border, y - border, w + border * 2, h + border * 2);
    ctx.restore();
    photo(ctx, get(item.id, 'S', sample), item, x, y, w, h,
      { zoom: 1.03 + 0.035 * t, alpha: t, rotate: (i % 2 ? 1 : -1) * 0.018 });
  }
}

/** Visible media after the collage, from back to front. Shared by loading and drawing. */
function panels(frame: number, plan: Plan): Panel[] {
  const block = plan.blocks.find(item => frame < item.end) ?? plan.blocks.at(-1);
  if (!block) return [];
  const beat = beatIn(block, frame);
  const film = block.kind === 'film';
  const scroll = film ? filmScroll(beat) : 0;
  return block.cells.flatMap((cell, index) => {
    const start = cellStart(block, cell);
    if (frame < start || (cell.until !== undefined && beat >= cell.until)) return [];
    const [x, top, w, h] = cell.box;
    const y = top - scroll;
    if (y >= 1 || y + h <= 0) return [];
    const progress = clamp((frame - start) / Math.max(1, block.end - start));
    return [{
      slot: block.first + index,
      x: x * W, y: y * H, w: w * W, h: h * H,
      elapsed: frame - start,
      // The first frame of a fade already shows a trace, as in the reference.
      alpha: cell.fade ? clamp((beat - cell.beat + .06) / cell.fade) : 1,
      zoom: block.kind === 'cut' ? 1.04 + .065 * progress : 1,
      radius: film ? 22 : 0,
    }];
  });
}

function main(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup, plan: Plan) {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  for (const panel of panels(frame, plan)) {
    const { item, sample } = resolve(scene, panel.slot, panel.elapsed);
    photo(ctx, get(item.id, 'L', sample), item, panel.x, panel.y, panel.w, panel.h, panel);
  }
  // The editable title rides on the first layout only.
  if (frame >= (plan.blocks[0]?.end ?? 0)) return;
  const shade = ctx.createLinearGradient(0, H * .54, 0, H);
  shade.addColorStop(0, '#0000'); shade.addColorStop(1, '#0a080a8c');
  ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);
  text(ctx, scene.title, W / 2, H * .80, 35, '#fff', W * .8, { family: 'Georgia, serif', weight: 500, shadow: true });
}

function assets(frame: number, scene: Scene, plan: Plan): AssetReq[] {
  if (!scene.photos.length) return [];
  const opening = frame < MAIN_START;
  const tier = opening ? 'S' : 'L';
  const shown = opening
    ? Array.from({ length: cardCount(frame, scene) }, (_, slot) => ({ slot, elapsed: frame }))
    : panels(frame, plan);
  return uniqueRequests(shown.map(({ slot, elapsed }) => {
    const { item, sample } = resolve(scene, slot, elapsed);
    return { id: item.id, tier, ...(sample === undefined ? {} : { sample }) };
  }));
}

function draw(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup, plan: Plan) {
  if (frame < MAIN_START) collage(ctx, frame, scene, get);
  else main(ctx, frame, scene, get, plan);
}

export const photoDumpPhotoCapacity = () => CAPACITY;

/** One position per item, with spare time given to clips. */
export function photoDumpOnBeat(base: Template, scene: Scene): Template {
  const plan = planPhotoDump(scene.photos);
  return {
    ...base,
    paced: { used: plan.used, clipped: plan.clipped },
    frames: () => plan.total, durationFor: () => plan.total / 30,
    assetsAt: (frame, current) => assets(frame, current, plan),
    draw: (ctx, frame, current, get) => draw(ctx, frame, current, get, plan),
  };
}

export const template: Template = {
  id: 'photo-dump', soundtrack: 'photo-dump', stage: { width: W, height: H },
  frames: () => TOTAL, durationFor: () => TOTAL / 30,
  assetsAt: (frame, scene) => assets(frame, scene, fullPlan),
  draw: (ctx, frame, scene, get) => draw(ctx, frame, scene, get, fullPlan),
};
