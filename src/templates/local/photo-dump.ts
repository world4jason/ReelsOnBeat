import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type Template } from '../contract';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { clamp, photo, smooth, text, uniqueRequests } from './collage-utils';
import {
  beatIn, CAPACITY, cellStart, COLLAGE_SLOTS, filmScroll, fullPlan, MAIN_START, planPhotoDump, TOTAL, type Plan,
} from './photo-dump-schedule';

const W = 720, H = 1280;
/**
 * Opening collage: twelve large cards overlapping edge to edge on a cream
 * ground, as in the reference. Cards fade in roughly every ten frames; the
 * big centre card lands near the end, on top of its neighbours.
 * Boxes are [x, y, w, h] in stage pixels, in appearance order.
 */
const CARDS = [
  [0, 0, 240, 270], [215, 0, 260, 390], [460, 0, 260, 270],
  [0, 255, 250, 340], [440, 255, 280, 340],
  [0, 540, 230, 440], [490, 540, 230, 370],
  [0, 955, 275, 325], [260, 955, 275, 325], [505, 880, 215, 260],
  [120, 420, 440, 540], [505, 1125, 215, 155],
] as const;
const CARD_START = 3;
const CARD_STEP = 10;
const CARD_FADE = 16;
/** The reference opens on the finished collage with its title, then rebuilds it. */
const COVER_FRAMES = 3;

type Panel = {
  slot: number; x: number; y: number; w: number; h: number;
  elapsed: number; alpha: number; zoom: number; radius: number;
};

const cardCount = (frame: number) =>
  Math.min(COLLAGE_SLOTS, Math.max(0, Math.floor((frame - CARD_START) / CARD_STEP) + 1));

function resolve(scene: Scene, slot: number, elapsed: number) {
  const item = scene.photos[slot % scene.photos.length]!;
  return { item, sample: sampleAtVideoFrame(item, elapsed) };
}

function collage(ctx: Ctx2D, f: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = '#f0ead8'; ctx.fillRect(0, 0, W, H);
  const cover = f < COVER_FRAMES;
  const visible = cover ? COLLAGE_SLOTS : cardCount(f);
  for (let i = 0; i < visible; i++) {
    const [x, y, w, h] = CARDS[i]!;
    const t = cover ? 1 : smooth((f - CARD_START - i * CARD_STEP) / CARD_FADE);
    if (t <= 0) continue;
    const { item, sample } = resolve(scene, i, cover ? 0 : f);
    photo(ctx, get(item.id, 'S', sample), item, x, y, w, h, { zoom: 1.02, alpha: t });
  }
  if (cover) {
    text(ctx, scene.title, W * .34, H * .47, 54, '#fff', W * .6, {
      family: "'Snell Roundhand', cursive", weight: 500, shadow: true,
    });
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
      zoom: block.kind === 'cut' ? 1.04 + .065 * progress : 1.02,
      radius: film ? 23 : 0,
    }];
  });
}

function main(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup, plan: Plan) {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  for (const panel of panels(frame, plan)) {
    const { item, sample } = resolve(scene, panel.slot, panel.elapsed);
    photo(ctx, get(item.id, 'L', sample), item, panel.x, panel.y, panel.w, panel.h, panel);
  }
}

function assets(frame: number, scene: Scene, plan: Plan): AssetReq[] {
  if (!scene.photos.length) return [];
  const opening = frame < MAIN_START;
  const tier = opening ? 'S' : 'L';
  const shown = opening
    ? Array.from({ length: frame < COVER_FRAMES ? COLLAGE_SLOTS : cardCount(frame) },
      (_, slot) => ({ slot, elapsed: frame < COVER_FRAMES ? 0 : frame }))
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

/** The full reference storyboard; short sets loop, clips cut on the beat. */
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
